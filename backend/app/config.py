from pydantic_settings import BaseSettings,SettingsConfigDict


class Settings(BaseSettings):
    SUPABASE_URL: str
    SUPABASE_SERVICE_KEY: str
    WEAVIATE_URL: str
    WEAVIATE_API_KEY: str
    GROQ_API_KEY: str
    WEAVIATE_COLLECTION: str = "PolicyChunk"
    
    
    
    UPSTASH_REDIS_REST_URL: str | None = None
    UPSTASH_REDIS_REST_TOKEN: str | None = None
    GEMINI_API_KEY: str | None = None
    RATE_LIMIT_PER_MIN: int = 20
    CACHE_TTL_SECONDS: int = 3600
    MIN_RERANK_SCORE: float = 0.0005

    model_config = SettingsConfigDict(
        env_file=".env",
        extra="ignore",
    )

settings = Settings()