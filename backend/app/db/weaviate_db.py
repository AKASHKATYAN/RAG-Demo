import weaviate
from weaviate.classes.init import Auth
from weaviate.classes.config import Configure, Property, DataType
from app.config import settings

def get_weaviate_client():
    return weaviate.connect_to_weaviate_cloud(
        cluster_url=settings.WEAVIATE_URL,
        auth_credentials=Auth.api_key(settings.WEAVIATE_API_KEY),
    )

def init_weaviate_collection():
    with get_weaviate_client() as client:
        if client.collections.exists(settings.WEAVIATE_COLLECTION):
            return

        client.collections.create(
            name=settings.WEAVIATE_COLLECTION,
            vector_config=Configure.Vectors.self_provided(),
            properties=[
                Property(name="content", data_type=DataType.TEXT),
                Property(name="parent_id", data_type=DataType.TEXT),
                Property(name="document_id", data_type=DataType.TEXT),
                Property(name="filename", data_type=DataType.TEXT),
                Property(name="page_num", data_type=DataType.INT),
                Property(name="section_header", data_type=DataType.TEXT),
                Property(name="department", data_type=DataType.TEXT),
                Property(name="access_level", data_type=DataType.TEXT),
                Property(name="is_active", data_type=DataType.BOOL),
            ],
        )