import { useState } from 'react';
import { BookOpen, CheckCircle2, ChevronDown, ChevronUp, Circle, LogOut } from 'lucide-react';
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
  const [expanded, setExpanded] = useState(false);

  return (
    <section
      aria-label="Active tutorial objectives"
      data-testid="tutorial-objective-bar"
      className="pointer-events-auto max-w-md rounded-2xl border border-primary/50 bg-card/95 shadow-md backdrop-blur-xs"
    >
      <div className="flex items-center justify-between gap-2 px-2.5 py-1.5">
        <ActionButton
          size="sm"
          variant="ghost"
          data-testid="btn-tutorial-pill-toggle"
          aria-expanded={expanded}
          className="h-8 min-h-0 flex-1 justify-start gap-2 rounded-full px-2"
          onClick={() => setExpanded((prev) => !prev)}
        >
          <StatusBadge tone="action" compact testId="tutorial-mission-badge">
            {`M${mission.order}/7 · ${mission.title}`}
          </StatusBadge>
          <StatusBadge tone={evaluation.allCompleted ? 'success' : 'neutral'} compact>
            {`${evaluation.completedCount}/${evaluation.totalCount}`}
          </StatusBadge>
          {expanded ? (
            <ChevronUp className="ml-auto h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          ) : (
            <ChevronDown className="ml-auto h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          )}
        </ActionButton>
      </div>

      {expanded ? (
        <div
          data-testid="tutorial-objective-details"
          className="flex flex-col gap-2 border-t border-border/80 px-3 py-2.5"
        >
          <ul className="flex flex-col gap-1.5">
            {evaluation.objectives.map((obj) => (
              <li
                key={obj.id}
                data-testid={`tutorial-obj-${obj.id}`}
                className="flex items-center gap-1.5 rounded-lg border border-border/70 bg-muted/50 px-2.5 py-1.5 text-label"
              >
                {obj.completed ? (
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-success" aria-hidden="true" />
                ) : (
                  <Circle className="h-3.5 w-3.5 shrink-0 text-warning" aria-hidden="true" />
                )}
                <span
                  className={
                    obj.completed ? 'text-muted-foreground line-through' : 'text-foreground'
                  }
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

          <div className="flex flex-wrap items-center gap-2 pt-0.5">
            <ActionButton
              size="sm"
              variant="outline"
              data-testid="btn-tutorial-briefing"
              className="h-9 min-h-[36px]"
              onClick={onOpenBriefing}
            >
              <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Briefing</span>
            </ActionButton>
            <ActionButton
              size="sm"
              variant="outline"
              data-testid="btn-tutorial-exit"
              className="h-9 min-h-[36px]"
              onClick={onExitTutorial}
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Exit Tutorial</span>
            </ActionButton>
          </div>
        </div>
      ) : null}
    </section>
  );
}
