#!/usr/bin/env python3
"""Confere no JUnit que os testes no aparelho simulado RODARAM, e passaram.

Uso: conferir_instrumentados.py Classe=casos [Classe=casos ...]

O Gradle termina bem mesmo quando nenhum caso executa. Aqui, caso ignorado não
conta, e classe que faltou reprova. Só nomes de classe e contagens são impressos.
"""
from pathlib import Path
import sys
import xml.etree.ElementTree as ET

RESULTS = Path(__file__).resolve().parents[2] / "android/app/build/outputs/androidTest-results/connected"


def main(arguments):
    expected = {name: int(count) for name, count in (item.split("=") for item in arguments)}
    if not expected:
        raise SystemExit("INSTRUMENTED_NOTHING_EXPECTED")
    ran = dict.fromkeys(expected, 0)
    broken = 0
    for path in sorted(RESULTS.rglob("*.xml")) if RESULTS.exists() else []:
        for case in ET.parse(path).getroot().iter("testcase"):
            name = case.get("classname", "").rsplit(".", 1)[-1]
            broken += case.find("failure") is not None or case.find("error") is not None
            if name in ran and case.find("skipped") is None:
                ran[name] += 1
    print(f"INSTRUMENTED ran={ran} broken={broken}")
    if broken or ran != expected:
        raise SystemExit(f"INSTRUMENTED_NOT_PROVEN expected={expected}")


if __name__ == "__main__":
    main(sys.argv[1:])
