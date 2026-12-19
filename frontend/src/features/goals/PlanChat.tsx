import { useEffect, useRef, useState } from 'react';

const questions = [
  { id: 'payout', label: 'Когда начнутся выплаты?' },
  { id: 'contribution', label: 'Хватает ли моего взноса?' },
] as const;

type Question = (typeof questions)[number];

export function PlanChat({ answers }: { answers: Record<Question['id'], string> }) {
  const [asked, setAsked] = useState<Question[]>([]);
  const history = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const thread = history.current;
    if (thread && asked.length > 0) thread.scrollTop = thread.scrollHeight;
  }, [asked.length]);

  return (
    <section className="card cabinet-chat" aria-labelledby="cabinet-chat-title">
      <h2 id="cabinet-chat-title">Чат о вашем плане</h2>
      <div
        className="cabinet-chat-history"
        ref={history}
        role="log"
        aria-label="История разговора"
        tabIndex={0}
      >
        <p className="cabinet-chat-message">Выберите вопрос о вашем пенсионном плане.</p>
        <ol className="cabinet-chat-turns">
          {asked.map((question, index) => (
            <li className="cabinet-chat-turn" key={index}>
              <p className="cabinet-chat-message cabinet-chat-user">
                <span className="visually-hidden">Вы. </span>
                {question.label}
              </p>
              <p className="cabinet-chat-message">
                <span className="visually-hidden">Ответ. </span>
                {answers[question.id]}
              </p>
            </li>
          ))}
        </ol>
      </div>
      <div className="cabinet-chat-questions" role="group" aria-label="Готовые вопросы">
        {questions.map((question) => (
          <button
            key={question.id}
            type="button"
            className="secondary"
            onClick={() => {
              setAsked((previous) => [...previous, question]);
            }}
          >
            {question.label}
          </button>
        ))}
      </div>
    </section>
  );
}
