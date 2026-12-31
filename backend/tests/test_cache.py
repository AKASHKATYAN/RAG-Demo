from app.services import cache


def test_cache_key_normalizes_whitespace_and_case():
    k1 = cache._make_cache_key("Tell me about Leave Policy", "employee", "HR")
    k2 = cache._make_cache_key("  tell me   about leave policy  ", "EMPLOYEE", "hr")
    assert k1 == k2


def test_cache_key_isolates_roles_and_departments():
    k_emp = cache._make_cache_key("bonus policy", "employee", "HR")
    k_mgr = cache._make_cache_key("bonus policy", "manager", "HR")
    k_fin = cache._make_cache_key("bonus policy", "employee", "Finance")
    assert k_emp != k_mgr
    assert k_emp != k_fin


def test_redis_cache_set_and_get(monkeypatch):
    store = {}

    class FakeRedis:
        def get(self, key):
            return store.get(key)

        def set(self, key, value, ex=None):
            store[key] = value

    monkeypatch.setattr(cache, "redis_client", FakeRedis())

    assert cache.get_cached_answer("sick leave", "employee", "HR") is None

    sources = [{"id": 1, "filename": "HR.pdf", "page_num": 4}]
    cache.set_cached_answer("sick leave", "employee", "HR", "12 days per year.", sources)

    hit = cache.get_cached_answer("  SICK LEAVE ", "employee", "HR")
    assert hit is not None
    assert hit["answer"] == "12 days per year."
    assert hit["sources"] == sources