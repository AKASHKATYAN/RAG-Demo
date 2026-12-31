import pymupdf4llm

def parse_pdf_to_pages(file_path: str) -> list[dict]:
    """Extracts PDF into Markdown page-by-page, preserving tables and headers."""
    pages = pymupdf4llm.to_markdown(file_path, page_chunks=True)
    return [
        {
            "page_num": p["metadata"]["page"] + 1,
            "markdown": p["text"].strip(),
        }
        for p in pages
        if p["text"].strip()
    ]