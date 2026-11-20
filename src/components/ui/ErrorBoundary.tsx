// Fängt Abstürze einzelner Bereiche ab, damit nicht die ganze App schwarz wird.
// (React verlangt dafür eine Klassen-Komponente.)
import { Component, type ErrorInfo, type ReactNode } from "react";
import { AlertTriangle, RotateCcw } from "lucide-react";
import { Button } from "./Button";
import { EmptyState } from "./EmptyState";

interface Props {
  children: ReactNode;
  /** Kurzer Name des Bereichs für die Meldung */
  area?: string;
}

interface State {
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("DARKCORE-Bereichsfehler:", error, info.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="dc-errorboundary">
        <EmptyState
          icon={<AlertTriangle />}
          title={`${this.props.area ?? "Dieser Bereich"} konnte nicht angezeigt werden`}
          text={`Fehler: ${this.state.error.message}. Deine Daten sind davon nicht betroffen.`}
          action={
            <Button size="sm" variant="secondary" icon={<RotateCcw />} onClick={() => this.setState({ error: null })}>
              Erneut versuchen
            </Button>
          }
        />
      </div>
    );
  }
}
