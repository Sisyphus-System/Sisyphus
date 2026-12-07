const getStartedButton = document.getElementById("get-started-button");

if (getStartedButton) {
  getStartedButton.addEventListener("click", () => {
    window.location.href = "/user-creation.html";
  });
}