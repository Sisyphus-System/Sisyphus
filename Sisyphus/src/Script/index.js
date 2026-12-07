import { createMoneyVariable } from "./create-money-variable.js";

createMoneyVariable()
  .then(() => console.info("Money variable initialized on app launch"))
  .catch((error) =>
    console.error("Failed to initialize money variable on app launch", error),
  );

const getStartedButton = document.getElementById("get-started-button");

if (getStartedButton) {
  getStartedButton.addEventListener("click", () => {
    window.location.href = "/user-creation.html";
  });
}