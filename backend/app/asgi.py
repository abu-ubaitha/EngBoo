"""Production entrypoint:  uvicorn app.asgi:app"""
from .main import create_app

app = create_app()   # reads SUPABASE_URL / SUPABASE_ANON_KEY etc. from the environment
