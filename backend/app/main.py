from typing import Any, Dict, List, Optional
from fastapi import Depends, FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field, field_validator, ConfigDict
from pydantic.alias_generators import to_camel
from sqlalchemy.orm import Session

from .core.config import settings as runtime_settings
from .core.metrics import metrics_middleware, metrics_endpoint
from .agents.graph import invoke_graph
from . import jobs, knowledge, sources, auth, performance
from .api import ml_routes, simulation_routes
from .integrations import fastf1_client
from .analytics.physics_model import (
    SetupParams,
    predict_lap_performance,
    run_monte_carlo_strategy,
)
from .core.config import settings
from .archive import router
from .core.db import Base, engine, get_db
from .ml.predictor import predict_lap_ml, train_and_evaluate
from .models.entities import AIConversationMessage, ChallengeAttempt, SavedSetup

if engine.dialect.name=="sqlite" and runtime_settings.env=="development":
    Base.metadata.create_all(bind=engine)

app = FastAPI(
    title="DeltaZero API",
    description="AI-Powered Motorsport Engineering & Race Intelligence Platform",
    version="1.0.0",
)

app.middleware('http')(auth.protect)
app.middleware('http')(metrics_middleware)
app.include_router(jobs.router)
app.include_router(performance.router)
app.include_router(knowledge.router)
app.include_router(router)
app.include_router(sources.router)
app.include_router(ml_routes.router)
app.include_router(simulation_routes.router)
app.include_router(fastf1_client.router)


@app.get("/metrics", include_in_schema=False)
def prometheus_metrics():
    return metrics_endpoint()
origins = [o.strip() for o in settings.cors_origins.split(",") if o.strip()]
app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class SetupInput(BaseModel):
    name: str = Field(default="Custom Setup", max_length=120)
    circuit_id: str = Field(default="monza", max_length=64)
    front_wing: float = Field(default=22.0, ge=0, le=45)
    rear_wing: float = Field(default=24.0, ge=0, le=45)
    suspension_stiffness: float = Field(default=6.0, ge=1, le=10)
    brake_balance: float = Field(default=56.0, ge=45, le=70)
    tire_pressure: float = Field(default=22.0, ge=18, le=26)
    tire_compound: str = Field(default="medium", pattern=r"^(soft|medium|hard|intermediate|wet)$")
    track_wetness: float = Field(default=0.0, ge=0, le=100)


class MonteCarloInput(BaseModel):
    race_laps: int = Field(default=40, ge=10, le=75)
    stints: List[Dict[str, Any]] = Field(min_length=1,max_length=75)

    @field_validator("stints")
    @classmethod
    def check_stints(cls,value,info):
        last=0
        for item in value:
            lap=item.get("end_lap")
            if type(lap)!=int or not last<lap<=info.data.get("race_laps",0) or item.get("compound") not in ("soft","medium","hard","intermediate","wet"):
                raise ValueError("Invalid stint sequence")
            last=lap
        if last!=info.data["race_laps"]:
            raise ValueError("Plan must cover the race")
        return value
    weather_wetness: float = Field(default=0.0, ge=0, le=100)
    simulations: int = Field(default=200, ge=20, le=1000)
    seed: int = Field(default=42)


class EngineerSetup(SetupInput):
    model_config=ConfigDict(alias_generator=to_camel,populate_by_name=True)


class AIQuestionInput(BaseModel):
    question: str = Field(min_length=2, max_length=1000)
    session_key: str = Field(default="default", max_length=64)
    setup: Optional[EngineerSetup] = None


class ChallengeEvalInput(BaseModel):
    challenge_id: str
    setup: SetupInput


@app.get("/api/v1/health")
def health_check():
    return {
        "status": "ok",
        "service": "deltazero-backend",
        "ai_provider": settings.ai_provider,
        "ai_configured": bool(
            settings.gemini_api_key
            or settings.openai_api_key
            or settings.groq_api_key
            or settings.openrouter_api_key
        ),
    }


@app.post("/api/v1/simulation/predict")
def sim_predict(payload: SetupInput):
    params = SetupParams(
        front_wing=payload.front_wing,
        rear_wing=payload.rear_wing,
        suspension_stiffness=payload.suspension_stiffness,
        brake_balance=payload.brake_balance,
        tire_pressure=payload.tire_pressure,
        tire_compound=payload.tire_compound,
        track_wetness=payload.track_wetness,
    )
    perf = predict_lap_performance(params)
    return {**perf, "provenance": "Simulated Data"}


@app.post("/api/v1/strategy/monte-carlo")
def strategy_monte_carlo(payload: MonteCarloInput):
    if not payload.stints:
        raise HTTPException(status_code=400, detail="At least one stint is required.")
    return run_monte_carlo_strategy(
        race_laps=payload.race_laps,
        stints=payload.stints,
        weather_wetness=payload.weather_wetness,
        simulations=payload.simulations,
        seed=payload.seed,
    )


@app.post("/api/v1/ml/predict")
def ml_predict(payload: SetupInput):
    params = SetupParams(
        front_wing=payload.front_wing,
        rear_wing=payload.rear_wing,
        suspension_stiffness=payload.suspension_stiffness,
        brake_balance=payload.brake_balance,
        tire_pressure=payload.tire_pressure,
        tire_compound=payload.tire_compound,
        track_wetness=payload.track_wetness,
    )
    return predict_lap_ml(params)


@app.post("/api/v1/ml/retrain")
def ml_retrain():
    return {"status": "retrained", **train_and_evaluate(), "provenance": "ML Prediction"}


@app.post("/api/v1/ai/ask")
async def ai_ask(payload: AIQuestionInput, db: Session = Depends(get_db)):
    reply = (await invoke_graph({
        "question": payload.question,
        "session_key": payload.session_key,
        "setup": payload.setup.model_dump(by_alias=True) if payload.setup else {},
    }))["answer"]
    db.add(
        AIConversationMessage(
            session_key=payload.session_key,
            role="user",
            content=payload.question,
            provenance="User Prompt",
        )
    )
    db.add(
        AIConversationMessage(
            session_key=payload.session_key,
            role="assistant",
            content=reply["direct_answer"],
            provenance=reply["provenance"],
        )
    )
    db.commit()
    return reply


@app.get("/api/v1/workspace/setups")
def list_saved_setups(db: Session = Depends(get_db)):
    rows = db.query(SavedSetup).order_by(SavedSetup.created_at.desc()).limit(25).all()
    return [
        {
            "id": r.id,
            "name": r.name,
            "circuit_id": r.circuit_id,
            "front_wing": r.front_wing,
            "rear_wing": r.rear_wing,
            "suspension_stiffness": r.suspension_stiffness,
            "brake_balance": r.brake_balance,
            "tire_pressure": r.tire_pressure,
            "tire_compound": r.tire_compound,
            "track_wetness": r.track_wetness,
            "predicted_lap_sec": r.predicted_lap_sec,
            "created_at": r.created_at.isoformat(),
        }
        for r in rows
    ]


@app.post("/api/v1/workspace/setups")
def save_setup(payload: SetupInput, db: Session = Depends(get_db)):
    perf = predict_lap_performance(
        SetupParams(
            front_wing=payload.front_wing,
            rear_wing=payload.rear_wing,
            suspension_stiffness=payload.suspension_stiffness,
            brake_balance=payload.brake_balance,
            tire_pressure=payload.tire_pressure,
            tire_compound=payload.tire_compound,
            track_wetness=payload.track_wetness,
        )
    )
    row = SavedSetup(
        name=payload.name,
        circuit_id=payload.circuit_id,
        front_wing=payload.front_wing,
        rear_wing=payload.rear_wing,
        suspension_stiffness=payload.suspension_stiffness,
        brake_balance=payload.brake_balance,
        tire_pressure=payload.tire_pressure,
        tire_compound=payload.tire_compound,
        track_wetness=payload.track_wetness,
        predicted_lap_sec=perf["lap_time_sec"],
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return {"id": row.id, "name": row.name, "predicted_lap_sec": row.predicted_lap_sec}


CHALLENGES = [
    {
        "id": "monza-low-drag",
        "title": "Monza Low-Drag Trim",
        "difficulty": "Beginner",
        "objective": "Reach at least 345 km/h top speed while keeping predicted lap time under 82.0s on dry track.",
        "hint": "Lower Front & Rear Wing angles below 15° and fit Soft or Medium tyres.",
    },
    {
        "id": "wet-mastery",
        "title": "Monsoon Setup Mastery",
        "difficulty": "Intermediate",
        "objective": "With Track Wetness at 75%, achieve a predicted lap time under 95.0s without front lockup.",
        "hint": "Switch to Wet tyres, soften suspension (≤ 5), and keep Brake Balance ≤ 58%.",
    },
    {
        "id": "high-downforce-attack",
        "title": "Maximum Downforce Attack",
        "difficulty": "Advanced",
        "objective": "Generate at least 15,000 N of downforce at 250 km/h while keeping lap time under 79.0s.",
        "hint": "Raise wings above 34° and use Soft tyres on a dry track.",
    },
]


@app.get("/api/v1/challenges")
def get_challenges(db: Session = Depends(get_db)):
    attempts = db.query(ChallengeAttempt).order_by(ChallengeAttempt.created_at.desc()).limit(20).all()
    return {
        "challenges": CHALLENGES,
        "recent_attempts": [
            {
                "challenge_id": a.challenge_id,
                "score": a.score,
                "passed": bool(a.passed),
                "summary": a.summary,
            }
            for a in attempts
        ],
    }


@app.post("/api/v1/challenges/evaluate")
def evaluate_challenge(payload: ChallengeEvalInput, db: Session = Depends(get_db)):
    s = payload.setup
    params = SetupParams(
        front_wing=s.front_wing,
        rear_wing=s.rear_wing,
        suspension_stiffness=s.suspension_stiffness,
        brake_balance=s.brake_balance,
        tire_pressure=s.tire_pressure,
        tire_compound=s.tire_compound,
        track_wetness=s.track_wetness,
    )
    perf = predict_lap_performance(params)
    passed = False
    score = 0
    summary = ""

    if payload.challenge_id == "monza-low-drag":
        passed = perf["top_speed_kmh"] >= 345.0 and perf["lap_time_sec"] < 82.0 and s.track_wetness == 0
        score = 100 if passed else max(20, int(perf["top_speed_kmh"] - 260))
        summary = f"Top Speed {perf['top_speed_kmh']} km/h, Lap {perf['lap_time_sec']}s"
    elif payload.challenge_id == "wet-mastery":
        passed = s.track_wetness >= 75 and perf["lap_time_sec"] < 95.0 and s.brake_balance <= 59
        score = 100 if passed else 40
        summary = f"Wetness {s.track_wetness}%, Lap {perf['lap_time_sec']}s, Compound {s.tire_compound}"
    elif payload.challenge_id == "high-downforce-attack":
        passed = perf["downforce_250_n"] >= 15000.0 and perf["lap_time_sec"] < 79.0
        score = 100 if passed else 50
        summary = f"Downforce {perf['downforce_250_n']} N, Lap {perf['lap_time_sec']}s"
    else:
        raise HTTPException(status_code=404, detail="Unknown challenge_id")

    db.add(
        ChallengeAttempt(
            challenge_id=payload.challenge_id,
            score=score,
            passed=1 if passed else 0,
            summary=summary,
        )
    )
    db.commit()
    return {"passed": passed, "score": score, "summary": summary, "provenance": "Simulated Data"}
