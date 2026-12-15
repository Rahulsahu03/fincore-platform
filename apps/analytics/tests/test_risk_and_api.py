from fastapi.testclient import TestClient
from app.main import SERVICE_SHARED_SECRET, app

client = TestClient(app)
AUTH = {"X-Service-Secret": SERVICE_SHARED_SECRET}


def test_health_and_service_auth_enforcement():
    assert client.get("/health").status_code == 200
    assert client.get("/ready").json()["decimal_exact"] is True

    # Missing service secret must fail with 401
    unauth = client.post("/api/v1/calculate/fee", json={"amount": "100.00"})
    assert unauth.status_code == 401


def test_calculate_endpoints_via_fastapi():
    res = client.post("/api/v1/calculate/fee", headers=AUTH, json={"amount": "250.00", "rate_bps": 100})
    assert res.status_code == 200
    assert res.json()["fee"] == "2.50"

    bad = client.post("/api/v1/calculate/fee", headers=AUTH, json={"amount": "-10.00"})
    assert bad.status_code == 400


def test_risk_analytics_and_ai_fallback():
    observations = [
        {
            "transaction_id": "t1",
            "user_id": "u1",
            "amount": "100.00",
            "beneficiary_id": "b1",
            "minutes_since_prev_tx": 10,
            "is_new_beneficiary": False,
        },
        {
            "transaction_id": "t2",
            "user_id": "u1",
            "amount": "1200.00",
            "beneficiary_id": "b2",
            "minutes_since_prev_tx": 1,
            "is_new_beneficiary": True,
        },
        {
            "transaction_id": "t3",
            "user_id": "u1",
            "amount": "1500.00",
            "beneficiary_id": "b2",
            "minutes_since_prev_tx": 2,
            "is_new_beneficiary": False,
        },
        {
            "transaction_id": "t4",
            "user_id": "u1",
            "amount": "1600.00",
            "beneficiary_id": "b2",
            "minutes_since_prev_tx": 1,
            "is_new_beneficiary": False,
        },
    ]

    risk_res = client.post("/api/v1/risk/analyze", headers=AUTH, json={"user_id": "u1", "observations": observations})
    assert risk_res.status_code == 200
    data = risk_res.json()
    assert data["is_decision_support"] is True
    assert "not proof of fraud" in data["disclaimer"]
    assert "RAPID_VELOCITY_BURST" in data["flags"]
    assert data["risk_score"] >= 70

    # AI anomaly explanation graceful fallback
    ai_res = client.post(
        "/api/v1/ai/explain-anomaly",
        headers=AUTH,
        json={"user_id": "u1", "observations": observations, "simulate_model_outage": True},
    )
    assert ai_res.status_code == 200
    assert ai_res.json()["degraded_fallback"] is True
    assert ai_res.json()["is_verified_fact"] is False
