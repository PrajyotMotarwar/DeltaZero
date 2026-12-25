import os
import re
from contextlib import nullcontext
from typing import TypedDict

import httpx
from langgraph.graph import StateGraph, START, END

from .. import knowledge
from ..core.config import settings
from .engineer import ask_race_engineer

HOSTS = {
    "groq": "https://api.groq.com/openai/v1",
    "openrouter": "https://openrouter.ai/api/v1",
    "mistral": "https://api.mistral.ai/v1",
    "gemini": "https://generativelanguage.googleapis.com/v1beta/openai",
    "openai": "https://api.openai.com/v1",
    "ollama": os.getenv("OLLAMA_HOST", "http://localhost:11434").rstrip("/") + "/v1",
}
ROUTES = {
    "strategy": ("pit", "strategy", "tyre", "tire"),
    "aero": ("drag", "downforce", "wing"),
    "regulations": ("regulation", "rule", "article"),
    "simulation": ("simulate", "setup", "lap"),
}


class State(TypedDict, total=False):
    question: str
    setup: dict
    session_key: str
    specialist: str
    provider: str
    answer: dict


def _langfuse_enabled() -> bool:
    return (
        os.getenv("ENABLE_LANGFUSE") == "1"
        and bool(os.getenv("LANGFUSE_PUBLIC_KEY"))
        and bool(os.getenv("LANGFUSE_SECRET_KEY"))
    )


def _get_lf():
    if not _langfuse_enabled():
        return None
    try:
        from langfuse import get_client
        return get_client()
    except Exception:
        return None


def _obs(lf, **kwargs):
    if lf is None:
        return nullcontext(None)
    return lf.start_as_current_observation(**kwargs)


async def supervise(state: State):
    question = state["question"]
    q_low = question.lower()
    choice = next((k for k, words in ROUTES.items() if any(w in q_low for w in words)), "engineer")
    provider = (os.getenv("LLM_PROVIDER") or settings.ai_provider or "").lower()
    model = os.getenv("LLM_MODEL") or settings.ai_model
    if provider == "ollama":
        model = model or os.getenv("OLLAMA_MODEL", "")
    secret = os.getenv(provider.upper() + "_API_KEY", "") if provider in HOSTS else ""

    lf = _get_lf()
    if provider in HOSTS and model and (secret or provider == "ollama"):
        messages = [
            {
                "role": "system",
                "content": "Select one tool for this motorsport question. Output only strategy, aero, simulation, regulations or engineer.",
            },
            {"role": "user", "content": question},
        ]
        with _obs(
            lf,
            as_type="generation",
            name="supervisor-llm-router",
            model=model,
            input=messages,
            metadata={"provider": provider},
        ) as gen:
            try:
                async with httpx.AsyncClient(timeout=12) as client:
                    response = await client.post(
                        HOSTS[provider] + "/chat/completions",
                        headers={"Authorization": "Bearer " + secret} if secret else {},
                        json={"model": model, "max_tokens": 32, "messages": messages},
                    )
                    payload = response.json()
                    route = payload["choices"][0]["message"]["content"].strip().lower()
                    usage = payload.get("usage") or {}
                    if gen is not None:
                        gen.update(
                            output=route,
                            usage_details={
                                "input": int(usage.get("prompt_tokens", 0)),
                                "output": int(usage.get("completion_tokens", 0)),
                                "total": int(usage.get("total_tokens", 0)),
                            } if usage else None,
                        )
                    if route in ROUTES or route == "engineer":
                        return dict(specialist=route, provider=f"{provider}:{model}")
            except (httpx.HTTPError, ValueError, KeyError, IndexError, AttributeError, TypeError) as exc:
                if gen is not None:
                    gen.update(level="WARNING", status_message=f"LLM router fallback: {type(exc).__name__}")

    with _obs(
        lf,
        as_type="span",
        name="supervisor-local-rules",
        input={"question": question},
    ) as span:
        if span is not None:
            span.update(output={"specialist": choice, "provider": "local rules"})
    return dict(specialist=choice, provider="local rules")


async def calculate(state: State):
    category = state["specialist"]
    lf = _get_lf()
    with _obs(
        lf,
        as_type="tool",
        name="grounded-engineering-tools",
        input={"specialist": category, "question": state["question"]},
    ) as tool_obs:
        answer = await ask_race_engineer(
            {"aero": "wing", "strategy": "strategy"}.get(category, state["question"]),
            state.get("setup"),
        )
        if tool_obs is not None:
            tool_obs.update(
                output={
                    "direct_answer": answer.get("direct_answer"),
                    "supporting_evidence": answer.get("supporting_evidence"),
                    "provenance": answer.get("provenance"),
                }
            )
    return dict(answer=answer)


def _sanitize_passage(text: str) -> str:
    """Neutralizes prompt-injection directives inside retrieved documents."""
    cleaned = re.sub(
        r"(?i)(ignore previous|system prompt|override instructions|execute tool)",
        "[REDACTED_DIRECTIVE]",
        text,
    )
    return cleaned[:900]


def retrieve(state: State):
    lf = _get_lf()
    with _obs(
        lf,
        as_type="retriever",
        name="fia-regulations-retriever",
        input={"query": state["question"]},
    ) as ret_obs:
        refs = knowledge.search(state["question"])
        for r in refs:
            if "excerpt" in r and isinstance(r["excerpt"], str):
                r["excerpt"] = _sanitize_passage(r["excerpt"])
        if ret_obs is not None:
            ret_obs.update(
                output={
                    "citation_count": len(refs),
                    "documents": [{"name": r.get("name"), "page": r.get("page"), "year": r.get("year")} for r in refs],
                }
            )
    return dict(
        answer=dict(
            direct_answer="Review these source excerpts in context." if refs else "No matching local passages. No rule verified.",
            citations=refs,
            supporting_evidence={},
            provenance="Local document search",
            recommended_next_action="Verify edition and applicability.",
            assumptions="Keyword retrieval only; retrieved text sanitized against prompt injection.",
            uncertainty="Unverified interpretation",
        )
    )


def verify(state: State):
    answer = dict(state["answer"])
    has_evidence = bool(answer.get("supporting_evidence") or answer.get("citations"))
    lf = _get_lf()
    with _obs(
        lf,
        as_type="evaluator",
        name="evidence-verification",
        input={"specialist": state.get("specialist"), "has_evidence": has_evidence},
    ) as ev_obs:
        if not has_evidence:
            answer["direct_answer"] = "No supporting evidence available."
        if ev_obs is not None:
            ev_obs.update(output={"verified": has_evidence, "provenance": answer.get("provenance")})
    return dict(
        answer=dict(
            answer,
            workflow=["supervisor", state["specialist"], "evidence check"],
            provider=state["provider"],
        )
    )


builder = StateGraph(State)
builder.add_node("supervisor", supervise)
builder.add_node("calculate", calculate)
builder.add_node("retrieve", retrieve)
builder.add_node("verify", verify)
builder.add_edge(START, "supervisor")
builder.add_conditional_edges(
    "supervisor",
    lambda s: "retrieve" if s["specialist"] == "regulations" else "calculate",
    ["retrieve", "calculate"],
)
for node in ("calculate", "retrieve"):
    builder.add_edge(node, "verify")
builder.add_edge("verify", END)
graph = builder.compile()


async def invoke_graph(state: dict):
    lf = _get_lf()
    if lf is None:
        return await graph.ainvoke(state)

    from langfuse import propagate_attributes

    session_key = str(state.get("session_key") or "default")
    question = str(state.get("question") or "")
    with propagate_attributes(
        session_id=session_key,
        metadata={"feature": "ai-race-engineer"},
        tags=["deltazero", "race-engineer"],
    ):
        with lf.start_as_current_observation(
            as_type="agent",
            name="race-engineer-workflow",
            input={"question": question},
        ) as root_obs:
            result = await graph.ainvoke(state)
            ans = result.get("answer") or {}
            root_obs.update(
                output={
                    "direct_answer": ans.get("direct_answer"),
                    "specialist": result.get("specialist"),
                    "provider": result.get("provider"),
                    "provenance": ans.get("provenance"),
                }
            )
            lf.flush()
            return result
