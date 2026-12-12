import morningAtFifty from '../../assets/morning-at-fifty.webp';

export function Landing({
  onStart,
  hasStarted,
  onGuide,
}: {
  onStart: () => void;
  hasStarted: boolean;
  onGuide: () => void;
}) {
  return (
    <>
      <section className="landing-hero" aria-labelledby="landing-title">
        <div className="landing-copy">
          <h1 id="landing-title">
            Тебе 50. <span>Утро теперь твоё.</span>
          </h1>
          <div className="landing-intro">
            <p>
              Представь, что бывшие коллеги идут на работу. Ты смотришь на них из окна и сам
              решаешь, как провести день.
            </p>
            <p>
              Хочешь так же? Прикинь, сколько нужно откладывать, чтобы к выбранному возрасту жить на
              личные накопления.
            </p>
            <div className="landing-actions">
              <button type="button" className="action" onClick={onStart}>
                {hasStarted ? 'Продолжить план' : 'Составить свой план'}
                <span aria-hidden="true">→</span>
              </button>
              <span>Без регистрации</span>
            </div>
          </div>
        </div>
        <div className="hero-art">
          <img src={morningAtFifty} alt="" width="1536" height="1024" fetchPriority="high" />
        </div>
      </section>
      <section className="landing-guide" aria-labelledby="guide-title">
        <h2 id="guide-title">От цели к плану</h2>
        <div className="guide-grid">
          <article>
            <span className="guide-icon guide-icon-goal" aria-hidden="true" />
            <h3>Определи нужную доплату</h3>
            <p>Прикинь, сколько тебе понадобится из своих накоплений сверх других поступлений.</p>
          </article>
          <article>
            <span className="guide-icon guide-icon-budget" aria-hidden="true" />
            <h3>Сверь взнос с бюджетом</h3>
            <p>
              Узнай, на сколько хватит накоплений и как меняется план, если увеличить взнос или дать
              себе больше времени.
            </p>
          </article>
          <article>
            <span className="guide-icon guide-icon-plan" aria-hidden="true" />
            <h3>Разберись, где копить</h3>
            <p>Пойми, как налоги и срок доступа к деньгам влияют на выбор счёта.</p>
            <button type="button" className="text-button guide-link" onClick={onGuide}>
              Налоги и ИИС-3 <span aria-hidden="true">→</span>
            </button>
          </article>
        </div>
      </section>
    </>
  );
}
