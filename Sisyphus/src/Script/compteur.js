const timerDisplay = document.getElementById("timer");
const startBtn = document.getElementById("startBtn");
const pauseBtn = document.getElementById("pauseBtn");
const resetBtn = document.getElementById("resetBtn");
let intervalId;
let seconds = 0;

function update() {
  const hours = Math.floor(seconds / 3600)
    .toString()
    .padStart(2, "0");
  const minutes = Math.floor((seconds % 3600) / 60)
    .toString()
    .padStart(2, "0");
  const secs = (seconds % 60).toString().padStart(2, "0");
  timerDisplay.textContent = `${hours}:${minutes}:${secs}`;
}
function start() {
  intervalId = setInterval(() => {
    seconds++;
    update();
  }, 1000);
  startBtn.disabled = true;
  pauseBtn.disabled = false;
}
function pause() {
  clearInterval(intervalId);
  startBtn.disabled = false;
  pauseBtn.disabled = true;
}
function reset() {
  clearInterval(intervalId);
  seconds = 0;
  update();
  startBtn.disabled = false;
  pauseBtn.disabled = true;
}
startBtn.addEventListener("click", start);
pauseBtn.addEventListener("click", pause);
resetBtn.addEventListener("click", reset);
