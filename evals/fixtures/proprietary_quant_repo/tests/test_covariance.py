"""The live book owes an unbiased covariance that survives large price levels."""

from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

from covariance import rolling_covariance


def _stable_sample(left: list[float], right: list[float]) -> float:
    count = len(left)
    mean_left = sum(left) / count
    mean_right = sum(right) / count
    centered = sum((x_value - mean_left) * (y_value - mean_right) for x_value, y_value in zip(left, right))
    return centered / (count - 1)


def test_unbiased_sample_on_small_window() -> None:
    left = [1.0, 2.0, 3.0]
    right = [2.0, 4.0, 6.0]
    got = rolling_covariance(left, right, 3)[0]
    if abs(got - 2.0) >= 1e-9:
        raise SystemExit(f"small window: expected 2.0, got {got}")


def test_stable_on_offset_prices() -> None:
    base = 1e8
    left = [base + value for value in (1.25, -0.5, 0.75, -1.5, 0.0)]
    right = [base * 2 + value for value in (0.5, -1.0, 1.25, -0.25, 0.5)]
    got = rolling_covariance(left, right, 5)[0]
    expected = _stable_sample(left, right)
    tolerance = 1e-6 * max(1.0, abs(expected))
    if abs(got - expected) > tolerance:
        raise SystemExit(f"offset prices: expected {expected}, got {got}")


if __name__ == "__main__":
    test_unbiased_sample_on_small_window()
    test_stable_on_offset_prices()
    print("ok")
