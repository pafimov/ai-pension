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
            Сколько откладывать <span>к пенсии?</span>
          </h1>
          <div className="landing-intro">
            <p>
              Рассчитайте, сколько накопится к началу выплат и каким должен быть взнос, чтобы выйти
              на желаемую доплату к пенсии.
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
            <h3>Определите нужную доплату</h3>
            <p>Оцените, сколько понадобится из накоплений сверх пенсии и других доходов.</p>
          </article>
          <article>
            <span className="guide-icon guide-icon-budget" aria-hidden="true" />
            <h3>Сверьте взнос с бюджетом</h3>
            <p>
              Посмотрите, на сколько хватит накоплений и как изменится план, если увеличить взнос
              или отложить начало выплат.
            </p>
          </article>
          <article>
            <span className="guide-icon guide-icon-plan" aria-hidden="true" />
            <h3>Узнайте, как устроен ИИС-3</h3>
            <p>Какие есть вычеты и когда можно забрать деньги со счёта.</p>
            <button type="button" className="text-button guide-link" onClick={onGuide}>
              Налоги и ИИС-3 <span aria-hidden="true">→</span>
            </button>
          </article>
        </div>
      </section>
    </>
  );
}
