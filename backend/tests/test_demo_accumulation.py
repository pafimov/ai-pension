from io import StringIO

import pytest
from django.core.management import call_command
from django.core.management.base import CommandError


def test_demo_shows_the_shortfall_at_the_available_contribution():
    output = StringIO()
    call_command("demo_accumulation", stdout=output)
    assert "Требуемый капитал 120000.00 ₽." in output.getvalue()
    assert "Доступный взнос в месяц 8000.00 ₽." in output.getvalue()
    assert "Требуемый взнос в месяц 10000.00 ₽." in output.getvalue()
    assert "Нехватка к началу выплат 24000.00 ₽." in output.getvalue()


def test_demo_immediate_start_shows_the_amount_to_add_today():
    output = StringIO()
    call_command("demo_accumulation", case="immediate", stdout=output)
    assert "Нужно добавить сейчас 30000.00 ₽." in output.getvalue()
    assert "Требуемый взнос" not in output.getvalue()


@pytest.mark.parametrize(
    ("case", "reason"),
    [
        ("concentration-limit", "Доля выпуска DEMO-01 100.00% превышает лимит 99.00%"),
        ("terminal-limit", "ниже минимума 110000.01"),
        ("missing-price", "DEMO-01: missing clean_price"),
        ("missing-payment", "DEMO-01: missing payment coupon-02"),
    ],
)
def test_demo_reports_a_rejected_scenario_without_proposing_a_contribution(case, reason):
    output = StringIO()
    with pytest.raises(CommandError, match=reason):
        call_command("demo_accumulation", case=case, stdout=output)
    assert output.getvalue() == ""
