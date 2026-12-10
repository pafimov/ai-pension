import morningImage from '../../assets/monday-morning.webp';
import pathImage from '../../assets/pension-path.webp';

export type Story = 'quiz' | 'sources' | 'morning';

export function IntroStory({
  step,
  choice,
  onChoice,
}: {
  step: Story;
  choice: string;
  onChoice: (choice: string) => void;
}) {
  if (step === 'quiz') {
    return (
      <>
        <p className="step-description">
          Угадай среднюю страховую пенсию по старости после индексации в январе 2026 года.
        </p>
        <div className="quiz-choices" role="group" aria-label="Варианты ответа">
          {['10 000 ₽', '27 000 ₽', '40 000 ₽'].map((answer) => (
            <button
              key={answer}
              className="choice"
              type="button"
              aria-pressed={choice === answer}
              aria-disabled={Boolean(choice) && choice !== answer}
              onClick={() => {
                if (!choice) onChoice(answer);
              }}
            >
              {answer}
            </button>
          ))}
        </div>
        {choice && (
          <div className="quiz-answer" role="status">
            <strong>{choice === '27 000 ₽' ? 'Верно!' : 'Правильный ответ 27 000 ₽.'}</strong>
            <p>
              Это средняя выплата по стране.{' '}
              <a
                href="https://sfr.gov.ru/press_center/news/~2026/11/12/286326"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Данные Социального фонда (новая вкладка)"
              >
                Данные Социального фонда
              </a>
            </p>
          </div>
        )}
      </>
    );
  }
  if (step === 'sources') {
    return (
      <>
        <p className="step-description">
          Соцфонд рассчитывает страховую пенсию по стажу и пенсионным баллам. Личные накопления
          могут стать вторым источником дохода.
        </p>
        <img className="story-image" src={pathImage} width="1200" height="800" alt="" />
      </>
    );
  }
  return (
    <>
      <p className="step-description">
        Представь обычное утро после выхода на пенсию. Сколько денег в месяц тебе нужно, чтобы жить
        так, как хочется? Начнём с твоих цифр.
      </p>
      <img className="story-image" src={morningImage} width="1000" height="667" alt="" />
    </>
  );
}
