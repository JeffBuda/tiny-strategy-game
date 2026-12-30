import { BookOpen, CheckCircle2, Circle, LogOut } from 'lucide-react';
import { ActionButton } from '@/components/elements/ActionButton';
import { StatusBadge } from '@/components/elements/StatusBadge';
import type { TutorialEvaluation, TutorialMissionDef } from '@/game/tacticsAdapter';

export interface TutorialObjectiveBarProps {
  readonly mission: TutorialMissionDef;
  readonly evaluation: TutorialEvaluation;
  readonly onOpenBriefing: () => void;
  readonly onExitTutorial: () => void;
}

export function TutorialObjectiveBar({
  mission,
  evaluation,
  onOpenBriefing,
  onExitTutorial,
}: TutorialObjectiveBarProps) {
  return (
    <section
      aria-label="Active tutorial objectives"
      data-testid="tutorial-objective-bar"
      className="flex flex-col gap-2 rounded-2xl border border-primary/40 bg-primary/5 p-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge tone="action" compact testId="tutorial-mission-badge">
            {`Mission ${mission.order}/7 · ${mission.title}`}
          </StatusBadge>
          <StatusBadge tone={evaluation.allCompleted ? 'success' : 'neutral'} compact>
            {`${evaluation.completedCount}/${evaluation.totalCount} Objectives`}
          </StatusBadge>
        </div>

        <div className="flex items-center gap-1.5">
          <ActionButton
            size="sm"
            variant="outline"
            data-testid="btn-tutorial-briefing"
            onClick={onOpenBriefing}
          >
            <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Briefing</span>
          </ActionButton>
          <ActionButton
            size="sm"
            variant="outline"
            data-testid="btn-tutorial-exit"
            onClick={onExitTutorial}
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Exit</span>
          </ActionButton>
        </div>
      </div>

      <ul className="grid gap-1.5 sm:grid-cols-3">
        {evaluation.objectives.map((obj) => (
          <li
            key={obj.id}
            data-testid={`tutorial-obj-${obj.id}`}
            className="flex items-center gap-1.5 rounded-lg border border-border/70 bg-card/90 px-2.5 py-1.5 text-label"
          >
            {obj.completed ? (
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-success" aria-hidden="true" />
            ) : (
              <Circle className="h-3.5 w-3.5 shrink-0 text-warning" aria-hidden="true" />
            )}
            <span
              className={obj.completed ? 'text-muted-foreground line-through' : 'text-foreground'}
            >
              {obj.label}
            </span>
          </li>
        ))}
      </ul>

      {evaluation.nextHint ? (
        <p data-testid="tutorial-next-hint" className="text-label text-muted-foreground">
          {`Tip: ${evaluation.nextHint}`}
        </p>
      ) : null}
    </section>
  );
}
