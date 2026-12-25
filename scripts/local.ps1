param([ValidateSet('knowledge','migrate','setup','import','train','test','api','ui','up','down','health')] [string]$Task='health')
$ErrorActionPreference='Stop'
Push-Location "$PSScriptRoot/.."
try {
    switch ($Task) {
        setup {
            npm ci
            if ($LASTEXITCODE) { throw 'Frontend installation failed' }
            python -m pip install -r backend/requirements.txt
        }
        knowledge { Set-Location backend; python -m app.regulations }
        migrate { Set-Location backend; python -m alembic upgrade head }
        import { Set-Location backend; python -m app.archive }
        train {
            Set-Location backend
            python -m app.train
            if ($LASTEXITCODE) { throw 'Lap training failed' }
            python -m app.performance
        }
        test {
            npm run build
            if ($LASTEXITCODE) { throw 'Build failed' }
            Set-Location backend
            python -m pytest -q
        }
        api { Set-Location backend; python -m uvicorn app.main:app --host 127.0.0.1 }
        ui { npm run dev -- --host 127.0.0.1 }
        up { docker compose up -d --build }
        down { docker compose stop }
        health { Invoke-RestMethod http://127.0.0.1:8000/api/v1/health; return }
    }
    if ($LASTEXITCODE) { throw "Failed $Task" }
} finally { Pop-Location }
