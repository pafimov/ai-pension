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
const monthlyError = document.getElementById("monthly-error");
const scenarioOptions = [...document.querySelectorAll("input[name='scenario']")];

let contribution = "8000";
let savedContribution = null;
let editing = false;
let calendarFrom = "result";

function setText(id, value) {
  document.getElementById(id).textContent = value;
}

function clearError() {
  monthlyError.hidden = true;
  monthly.removeAttribute("aria-invalid");
  monthly.setAttribute("aria-describedby", "monthly-help");
}

function updateAccount() {
  const example = examples[savedContribution];
  setText("account-summary", example.cabinet);
  setText("account-contribution", example.contribution);
  setText("account-capital", example.capital);
}

function show(name) {
  const target = document.getElementById(name);
  if (name === "account") updateAccount();
  screens.forEach((screen) => { screen.hidden = screen !== target; });
  const title = target.querySelector("h1");
  document.title = title.textContent + " · Личная пенсия";
  title.focus();
  window.scrollTo({top: 0, behavior: "instant"});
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

function openCalendar(from) {
  calendarFrom = from;
  scenarioOptions[0].checked = true;
  renderCalendar("base");
  const inAccount = from === "account";
  setText("calendar-context", inAccount ? "Сохранённый план · Учебный расчёт" : "Учебный расчёт");
  setText("calendar-back", inAccount ? "В кабинет" : "К результату");
  document.getElementById("save-plan").hidden = inAccount;
  document.getElementById("save-note").hidden = inAccount;
  show("calendar");
}

for (const button of document.querySelectorAll("[data-go]")) {
  button.addEventListener("click", () => {
    const destination = button.dataset.go;
    if (destination === "calendar") {
      openCalendar("result");
      return;
    }
    if (destination === "contribution") {
      editing = false;
      clearError();
    }
    show(destination);
  });
}

for (const button of document.querySelectorAll("[data-amount]")) {
  button.addEventListener("click", () => {
    monthly.value = button.dataset.amount;
    clearError();
  });
}

monthly.addEventListener("input", clearError);

document.getElementById("contribution-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const amount = monthly.value.replace(/\s/gu, "");
  if (!Object.hasOwn(examples, amount)) {
    setText(
      "monthly-error",
      amount ? "Для учебного примера выберите 8 000 ₽, 10 000 ₽ или 0 ₽." : "Укажите взнос. Если пока откладывать нечего, укажите 0 ₽.",
    );
    monthlyError.hidden = false;
    monthly.setAttribute("aria-invalid", "true");
    monthly.setAttribute("aria-describedby", "monthly-help monthly-error");
    monthly.focus();
    return;
  }
  contribution = amount;
  renderContribution();
  show("review");
});

for (const option of scenarioOptions) {
  option.addEventListener("change", () => renderCalendar(option.value));
}

document.getElementById("edit-contribution").addEventListener("click", () => {
  editing = true;
  monthly.value = contribution;
  clearError();
  show("contribution");
});

document.getElementById("contribution-back").addEventListener("click", () => {
  show(editing ? "review" : "goal");
});

document.getElementById("save-plan").addEventListener("click", () => {
  savedContribution = contribution;
  document.getElementById("open-account").hidden = false;
  document.getElementById("unavailable-account").hidden = false;
  show("account");
});

document.getElementById("account-calendar").addEventListener("click", () => openCalendar("account"));
document.getElementById("calendar-back").addEventListener("click", () => show(calendarFrom));
document.getElementById("check-zero").addEventListener("click", () => {
  editing = false;
  monthly.value = "0";
  clearError();
  show("contribution");
});

renderContribution();
renderCalendar("base");
