import os
import time
from app.config import settings
from app.db.supabase import supabase
from app.db.weaviate_db import get_weaviate_client
from app.ingestion.parser import parse_pdf_to_pages
from app.ingestion.chunker import split_into_parent_and_children
from app.services.embeddings import embed_texts
from app.logger import logger

def run_ingestion(
    file_path: str,
    filename: str,
    file_hash: str,
    department: str,
    access_level: str,
) -> dict:
    total_start = time.perf_counter()
    logger.info(
        f"Ingestion started | file={filename} | dept={department} | role={access_level}"
    )
    document_id = None

    try:
        # 1. Record document in Supabase
        doc_res = (
            supabase.table("documents")
            .insert(
                {
                    "filename": filename,
                    "sha256_hash": file_hash,
                    "department": department,
                    "access_level": access_level,
                    "is_active": True,
                }
            )
            .execute()
        )
        document_id = doc_res.data[0]["id"]
        logger.info(f"[{document_id}] Saved document record in Supabase")

        # 2. Parse PDF
        pages = parse_pdf_to_pages(file_path)
        logger.info(f"[{document_id}] Parsed {len(pages)} pages from {filename}")

        parent_count = 0
        children_to_index = []

        # 3. Chunk & save parents
        for page in pages:
            page_num = page["page_num"]
            parents = split_into_parent_and_children(page["markdown"])

            for parent in parents:
                parent_res = (
                    supabase.table("parent_chunks")
                    .insert(
                        {
                            "document_id": document_id,
                            "page_num": page_num,
                            "section_header": parent["header"],
                            "content": parent["content"],
                        }
                    )
                    .execute()
                )
                parent_id = parent_res.data[0]["id"]
                parent_count += 1

                for child_text in parent["children"]:
                    children_to_index.append(
                        {
                            "content": child_text,
                            "parent_id": parent_id,
                            "document_id": document_id,
                            "filename": filename,
                            "page_num": page_num,
                            "section_header": parent["header"],
                            "department": department,
                            "access_level": access_level,
                            "is_active": True,
                        }
                    )

        logger.info(
            f"[{document_id}] Created {parent_count} parent chunks "
            f"and {len(children_to_index)} child chunks"
        )

        # 4. Embed & batch-insert into Weaviate
        if children_to_index:
            emb_start = time.perf_counter()
            texts = [c["content"] for c in children_to_index]
            vectors = embed_texts(texts)
            logger.info(
                f"[{document_id}] Generated {len(vectors)} embeddings "
                f"in {(time.perf_counter() - emb_start):.2f}s"
            )

            with get_weaviate_client() as client:
                collection = client.collections.get(settings.WEAVIATE_COLLECTION)
                with collection.batch.dynamic() as batch:
                    for child, vector in zip(children_to_index, vectors):
                        batch.add_object(properties=child, vector=vector)

                # Surface any silent per-object Weaviate batch failures
                if collection.batch.failed_objects:
                    logger.error(
                        f"[{document_id}] Weaviate batch had "
                        f"{len(collection.batch.failed_objects)} failed objects"
                    )

            logger.info(f"[{document_id}] Indexed child chunks into Weaviate")

        elapsed = time.perf_counter() - total_start
        logger.info(f"[{document_id}] Ingestion completed in {elapsed:.2f}s")

        return {
            "document_id": document_id,
            "filename": filename,
            "pages_processed": len(pages),
            "parent_chunks": parent_count,
            "child_chunks_indexed": len(children_to_index),
        }

    except Exception as exc:
        logger.exception(
            f"[{document_id or 'pre-insert'}] Ingestion FAILED for {filename}: {exc}"
        )
        raise

    finally:
        if os.path.exists(file_path):
            os.remove(file_path)
            logger.info(f"Cleaned up temp file: {file_path}")