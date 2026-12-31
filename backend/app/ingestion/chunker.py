import re

def split_into_parent_and_children(markdown: str, child_words: int = 180, overlap: int = 30):
    """Splits a page's Markdown by headers into parents, then sliding-window children."""
    sections = re.split(r"(?m)^(#{1,3}\s+.+)$", markdown)
    parents = []

    current_header = "General"
    buffer = []

    for part in sections:
        part = part.strip()
        if not part:
            continue
        if re.match(r"^#{1,3}\s+", part):
            if buffer:
                parents.append({"header": current_header, "content": "\n".join(buffer)})
                buffer = []
            current_header = part.lstrip("#").strip()
        else:
            buffer.append(part)

    if buffer:
        parents.append({"header": current_header, "content": "\n".join(buffer)})

    # Create smaller overlapping child chunks linked to each parent
    for parent in parents:
        words = parent["content"].split()
        children = []
        start = 0
        while start < len(words):
            end = start + child_words
            children.append(" ".join(words[start:end]))
            if end >= len(words):
                break
            start += child_words - overlap
        parent["children"] = children

    return parents