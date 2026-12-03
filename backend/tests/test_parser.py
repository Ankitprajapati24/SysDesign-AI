import pytest

from backend.app.services.parser import _sanitize_class_diagram, _sanitize_flowchart


@pytest.mark.parametrize("line", [
    'start((Start)) --> A[Step]',
    'H --> Done([End])',
    'UC1(["Login"])',
    'DB[(Database)]',
    'A["Already (quoted)"] --> B',
])
def test_valid_shapes_are_left_alone(line):
    out = _sanitize_flowchart("flowchart TD\n    " + line).split("\n")[1].strip()
    assert '"(' not in out and '("[' not in out
    assert out.replace('"', "") == line.replace('"', "")


def test_special_chars_get_quoted():
    out = _sanitize_flowchart("flowchart TD\n    A[Pay (UPI)] --> B").split("\n")[1].strip()
    assert out == 'A["Pay (UPI)"] --> B'


def test_double_multiplicity_repaired():
    assert _sanitize_class_diagram('    A "1" "*" -- "1" B : has') == '    A "*" -- "1" B : has'
