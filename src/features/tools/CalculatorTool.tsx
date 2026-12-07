// Taschenrechner mit Tasten und Tastatur-Eingabe. Rechnet sicher (kein eval), siehe lib/calculator.ts.
import { useState } from "react";
import { Calculator } from "lucide-react";
import { Card } from "../../components/ui";
import { DECIMAL, evaluate, formatResult } from "../../lib/calculator";
import { t } from "../../lib/i18n";

const KEYS = ["C", "(", ")", "÷", "7", "8", "9", "×", "4", "5", "6", "−", "1", "2", "3", "+", "%", "0", DECIMAL, "="];

export function CalculatorTool() {
  const [expr, setExpr] = useState("");
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<string[]>([]);

  function calculate() {
    if (!expr.trim()) return;
    try {
      const value = evaluate(expr);
      const r = formatResult(value);
      setResult(r);
      setError(null);
      setHistory((h) => [`${expr} = ${r}`, ...h].slice(0, 5));
      setExpr(formatResult(value, false)); // Ergebnis direkt weiterverwenden (ohne Tausendertrennzeichen)
    } catch (e) {
      setError((e as Error).message);
    }
  }

  function press(k: string) {
    setError(null);
    if (k === "C") {
      setExpr("");
      setResult(null);
    } else if (k === "=") {
      calculate();
    } else {
      setExpr((x) => x + k);
    }
  }

  return (
    <Card title={t("Taschenrechner")} icon={<Calculator />} className="dc-tools__calc">
      <div className="dc-calc">
        <div className={error ? "dc-calc__display has-error" : "dc-calc__display"}>
          <span className="dc-calc__result">{error ?? (result != null ? `= ${result}` : " ")}</span>
          <input
            className="dc-calc__input"
            value={expr}
            placeholder="0"
            aria-label={t("Rechnung")}
            onChange={(e) => {
              setExpr(e.target.value);
              setError(null);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === "=") {
                e.preventDefault();
                calculate();
              } else if (e.key === "Escape") {
                setExpr("");
                setResult(null);
              }
            }}
          />
        </div>
        <div className="dc-calc__keys">
          {KEYS.map((k) => (
            <button
              key={k}
              className={k === "=" ? "is-eq" : "÷×−+".includes(k) ? "is-op" : k === "C" ? "is-clear" : undefined}
              onClick={() => press(k)}
            >
              {k}
            </button>
          ))}
        </div>
        {history.length > 0 && (
          <ul className="dc-calc__history">
            {history.map((h, i) => (
              <li key={i}>{h}</li>
            ))}
          </ul>
        )}
      </div>
    </Card>
  );
}
