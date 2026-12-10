import pathImage from '../../assets/pension-path.webp';

export function Landing({ onStart, hasStarted }: { onStart: () => void; hasStarted: boolean }) {
  return (
    <>
      <section className="landing-hero" aria-labelledby="landing-title">
        <div className="landing-copy">
          <h1 id="landing-title">
            Где твоя
            <br />
            <span>пенсия?</span>
          </h1>
          <p>Посмотри, сколько сможешь накопить и какой ежемесячный доход это даст.</p>
          <div className="landing-actions">
            <button type="button" className="action" onClick={onStart}>
              {hasStarted ? 'Продолжить план' : 'Составить план'}
              <span aria-hidden="true">→</span>
            </button>
            <span>Без регистрации</span>
          </div>
        </div>
        <div className="hero-art">
          <img src={pathImage} alt="" width="1200" height="800" fetchPriority="high" />
        </div>
      </section>
      <section className="landing-guide" aria-labelledby="guide-title">
        <h2 id="guide-title">От цели к плану</h2>
        <div className="guide-grid">
          <article>
            <span className="guide-icon guide-icon-goal" aria-hidden="true" />
            <h3>Выбери цель</h3>
            <p>Реши, сколько хочешь получать каждый месяц и когда начать выплаты.</p>
          </article>
          <article>
            <span className="guide-icon guide-icon-budget" aria-hidden="true" />
            <h3>Оцени свой бюджет</h3>
            <p>Укажи доходы, расходы и сумму, которую можешь откладывать.</p>
          </article>
          <article>
            <span className="guide-icon guide-icon-plan" aria-hidden="true" />
            <h3>Сравни цифры</h3>
            <p>Узнай, на какую выплату хватит накоплений и какой взнос нужен для цели.</p>
          </article>
        </div>
      </section>
    </>
  );
}
