"use strict";

const examples = {
  "8000": {
    contribution: "8 000 ₽",
    capital: "96 000 ₽",
    gap: "24 000 ₽",
    description: "Если откладывать по 8 000 ₽, к январю 2027 не хватит 24 000 ₽.",
    cabinet: "При выбранном взносе к январю не хватает 24 000 ₽. В календаре можно проверить, как будут идти выплаты, если накопить нужную сумму.",
  },
  "10000": {
    contribution: "10 000 ₽",
    capital: "120 000 ₽",
    gap: "0 ₽",
    description: "С выбранным взносом к январю 2027 накопится вся нужная сумма.",
    cabinet: "По прогнозу к январю накопится вся нужная сумма. Откройте календарь, чтобы проверить, что будет при пропуске купона.",
  },
  "0": {
    contribution: "0 ₽",
    capital: "0 ₽",
    gap: "120 000 ₽",
    description: "При нулевом взносе к январю 2027 не хватит всей нужной суммы.",
    cabinet: "При выбранном взносе накоплений в этом примере пока не будет. Откройте календарь, чтобы увидеть, для чего нужны 120 000 ₽.",
  },
};

const calendars = {
  base: {
    status: "В январе выплату покрывает резерв. В феврале хватает купонов.",
    coverage: "2 из 2 месяцев",
    gap: "0 ₽",
    payment: "Выплата 10 000 ₽",
    coupon: "20 000 ₽",
    reserve: "10 000 ₽",
  },
  missed: {
    status: "В феврале не хватает 10 000 ₽. Купон пропущен, а резерв израсходовали в январе.",
    coverage: "1 из 2 месяцев",
    gap: "10 000 ₽",
    payment: "Выплата 0 ₽",
    coupon: "0 ₽",
    reserve: "0 ₽",
  },
};

const screens = [...document.querySelectorAll(".screen")];
const monthly = document.getElementById("monthly");
const choices = [...document.querySelectorAll("[data-amount]")];
const scenarioOptions = [...document.querySelectorAll("input[name='scenario']")];
const visit = performance.timeOrigin;

let contribution = "8000";
let savedContribution = null;
let view = { visit, name: "home" };

function setText(id, value) {
  document.getElementById(id).textContent = value;
}

function clearError() {
  setText("monthly-error", "");
  monthly.removeAttribute("aria-invalid");
  monthly.setAttribute("aria-describedby", "monthly-help");
}

function contributionKey() {
  return monthly.value.trim().replace(/₽$/u, "").replace(/\s/gu, "").replace(/[,.]00$/u, "");
}

function updateInput() {
  clearError();
  const amount = contributionKey();
  for (const button of choices) {
    button.setAttribute("aria-pressed", String(button.dataset.amount === amount));
  }
}

function fillContribution(amount) {
  monthly.value = examples[amount].contribution.replace(/ ₽$/u, "");
  updateInput();
}

function updateAccount() {
  const example = examples[savedContribution];
  setText("account-summary", example.cabinet);
  setText("account-contribution", example.contribution);
  setText("account-capital", example.capital);
}

function display(nextView) {
  view = nextView;
  const target = document.getElementById(view.name);
  if (view.name === "account") updateAccount();
  if (view.name === "calendar") {
    const inAccount = view.from === "account";
    setText("calendar-context", inAccount ? "Сохранённый план · Учебный расчёт" : "Учебный расчёт");
    setText("calendar-back", inAccount ? "В кабинет" : "К результату");
    document.getElementById("save-plan").hidden = inAccount;
    document.getElementById("save-note").hidden = inAccount;
    for (const option of scenarioOptions) {
      option.checked = option.value === view.scenario;
    }
    renderCalendar(view.scenario);
  }
  for (const screen of screens) {
    screen.hidden = screen !== target;
  }
  const title = target.querySelector("h1");
  document.title = title.textContent + " · Личная пенсия";
  title.focus({ preventScroll: true });
  window.scrollTo(0, 0);
}

function show(name) {
  if (view.name === name) return;
  const nextView = { visit, name, from: view.name, scenario: "base" };
  history.pushState(nextView, "");
  display(nextView);
}

function renderContribution() {
  const example = examples[contribution];
  setText("review-contribution", example.contribution);
  setText("result-contribution", example.contribution);
  setText("result-capital", example.capital);
  setText("result-gap", example.gap);
  setText("result-description", example.description);
}

function renderCalendar(name) {
  const data = calendars[name];
  setText("scenario-status", data.status);
  setText("months-covered", data.coverage);
  setText("largest-gap", data.gap);
  setText("february-payment", data.payment);
  setText("february-coupon", data.coupon);
  setText("february-reserve", data.reserve);
  setText("february-gap", data.gap);
  document.getElementById("scenario-status").classList.toggle("stress", name === "missed");
}

history.scrollRestoration = "manual";
history.replaceState(view, "");

window.addEventListener("popstate", ({ state }) => {
  if (state?.visit === visit) {
    display(state);
  } else {
    const home = { visit, name: "home" };
    history.replaceState(home, "");
    display(home);
  }
});

document.querySelector(".skip").addEventListener("click", (event) => {
  event.preventDefault();
  document.getElementById("content").focus();
});

for (const button of document.querySelectorAll("[data-go]")) {
  button.addEventListener("click", () => {
    const destination = button.dataset.go;
    if (destination === "contribution") updateInput();
    show(destination);
  });
}

for (const button of document.querySelectorAll("[data-back]")) {
  button.addEventListener("click", () => history.back());
}

for (const button of choices) {
  button.addEventListener("click", () => {
    fillContribution(button.dataset.amount);
  });
}

monthly.addEventListener("input", updateInput);

document.getElementById("contribution-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const amount = contributionKey();
  if (!Object.hasOwn(examples, amount)) {
    setText(
      "monthly-error",
      amount ? "Для учебного примера выберите 8 000 ₽, 10 000 ₽ или 0 ₽." : "Укажите взнос. Если пока откладывать нечего, укажите 0 ₽.",
    );
    monthly.setAttribute("aria-invalid", "true");
    monthly.setAttribute("aria-describedby", "monthly-help monthly-error");
    monthly.focus();
    return;
  }
  contribution = amount;
  updateInput();
  renderContribution();
  show("review");
});

for (const option of scenarioOptions) {
  option.addEventListener("change", () => {
    view = { ...view, scenario: option.value };
    history.replaceState(view, "");
    renderCalendar(view.scenario);
  });
}

document.getElementById("edit-contribution").addEventListener("click", () => {
  fillContribution(contribution);
  show("contribution");
});

document.getElementById("save-plan").addEventListener("click", () => {
  savedContribution = contribution;
  document.getElementById("open-account").hidden = false;
  document.getElementById("unavailable-account").hidden = false;
  show("account");
});

document.getElementById("account-calendar").addEventListener("click", () => show("calendar"));
document.getElementById("check-zero").addEventListener("click", () => {
  fillContribution("0");
  show("contribution");
});

renderContribution();
renderCalendar("base");
