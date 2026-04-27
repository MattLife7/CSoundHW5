let audioContext = null;
let activeOscillators = [];
let generatedPitchClasses = [];
let generatedMidiNotes = [];
let playbackId = 0;
let animationId = 0;

function mod12(n) {
  return ((n % 12) + 12) % 12;
}

function parsePitchClasses(input) {
  const parts = input.split(",").map(part => part.trim()).filter(part => part !== "");

  if (parts.length === 0) {
    throw new Error("Please enter at least one pitch class.");
  }

  return parts.map(part => {
    const num = Number(part);

    if (!Number.isInteger(num) || num < 0 || num > 11) {
      throw new Error("Pitch classes must be integers between 0 and 11.");
    }

    return num;
  });
}

function midiToFrequency(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function pitchClassToName(pc) {
  const names = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
  return names[mod12(pc)];
}

function transpose(sequence, n) {
  return sequence.map(pc => mod12(pc + n));
}

function invert(sequence) {
  return sequence.map(pc => mod12(-pc));
}

function retrograde(sequence) {
  return [...sequence].reverse();
}

function randomInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function applyRandomOperation(sequence) {
  const choice = randomInt(0, 2);

  if (choice === 0) {
    const amount = randomInt(0, 11);
    return {
      label: `Transpose T${amount}`,
      result: transpose(sequence, amount)
    };
  }

  if (choice === 1) {
    return {
      label: "Inversion",
      result: invert(sequence)
    };
  }

  return {
    label: "Retrograde",
    result: retrograde(sequence)
  };
}

function buildComposition(initialSequence, steps) {
  let current = [...initialSequence];

  const history = [
    {
      label: "Initial sequence",
      result: [...current]
    }
  ];

  const fullPitchClassOutput = [...current];

  for (let i = 0; i < steps; i++) {
    const transformation = applyRandomOperation(current);
    current = transformation.result;

    history.push({
      label: transformation.label,
      result: [...current]
    });

    fullPitchClassOutput.push(...current);
  }

  return {
    history,
    pitchClasses: fullPitchClassOutput
  };
}

function pitchClassesToMidi(pitchClasses) {
  const octavePattern = [60, 72, 67, 79];

  return pitchClasses.map((pc, index) => {
    const base = octavePattern[index % octavePattern.length];
    return base + pc;
  });
}

function formatSequence(sequence) {
  return "[" + sequence.join(", ") + "]";
}

function formatNamedSequence(sequence) {
  return sequence.map(pc => `${pitchClassToName(pc)}(${pc})`).join("  ");
}

function renderHistory(history) {
  const historyDiv = document.getElementById("history");
  historyDiv.innerHTML = "";

  history.forEach((entry, index) => {
    const item = document.createElement("div");
    item.className = "history-item";
    item.innerHTML = `
      <span class="history-step">Step ${index}:</span>
      <strong>${entry.label}</strong><br>
      ${formatSequence(entry.result)}<br>
      <span>${formatNamedSequence(entry.result)}</span>
    `;
    historyDiv.appendChild(item);
  });
}

function renderOutput(pitchClasses, midiNotes) {
  const pitchSequence = document.getElementById("pitchSequence");
  const noteSequence = document.getElementById("noteSequence");

  pitchSequence.classList.remove("error");
  noteSequence.classList.remove("error");

  pitchSequence.textContent =
    formatSequence(pitchClasses) + "\n\n" + formatNamedSequence(pitchClasses);

  noteSequence.textContent = "[" + midiNotes.join(", ") + "]";
}

function renderError(message) {
  const pitchSequence = document.getElementById("pitchSequence");
  const noteSequence = document.getElementById("noteSequence");
  const historyDiv = document.getElementById("history");

  historyDiv.innerHTML = "";

  pitchSequence.classList.add("error");
  noteSequence.classList.add("error");

  pitchSequence.textContent = message;
  noteSequence.textContent = "Nothing generated.";
}

async function ensureAudioContext() {
  if (!audioContext) {
    audioContext = new (window.AudioContext || window.webkitAudioContext)();
  }

  if (audioContext.state === "suspended") {
    await audioContext.resume();
  }
}

function stopPlayback() {
  playbackId++;

  if (!audioContext) return;

  const now = audioContext.currentTime;
  const fadeTime = 0.18;

  activeOscillators.forEach(({ osc, gain }) => {
    try {
      gain.gain.cancelScheduledValues(now);
      gain.gain.setTargetAtTime(0.00001, now, fadeTime / 3);

      setTimeout(() => {
        try {
          osc.disconnect();
          gain.disconnect();
        } catch (err) {}
      }, (fadeTime + 0.05) * 1000);
    } catch (err) {}
  });

  activeOscillators = [];
}

async function playComposition() {
  if (generatedMidiNotes.length === 0) {
    alert("Generate a composition first.");
    return;
  }

  await ensureAudioContext();

  stopPlayback();

  const currentPlaybackId = playbackId;
  const tempoInput = document.getElementById("tempoInput");
  const noteDurationMs = Number(tempoInput.value);

  if (!Number.isFinite(noteDurationMs) || noteDurationMs < 120) {
    alert("Please enter a valid tempo in milliseconds.");
    return;
  }

  const noteDuration = noteDurationMs / 1000;
  const now = audioContext.currentTime;

  generatedMidiNotes.forEach((midi, index) => {
    if (currentPlaybackId !== playbackId) return;

    const osc = audioContext.createOscillator();
    const gain = audioContext.createGain();

    osc.type = "sine";
    osc.frequency.value = midiToFrequency(midi);

    osc.connect(gain);
    gain.connect(audioContext.destination);

    const startTime = now + index * noteDuration;
    const stopTime = startTime + noteDuration * 0.9;

    gain.gain.setValueAtTime(0, startTime);
    gain.gain.linearRampToValueAtTime(0.18, startTime + 0.02);
    gain.gain.setValueAtTime(0.18, stopTime - 0.03);
    gain.gain.linearRampToValueAtTime(0, stopTime);

    osc.start(startTime);
    osc.stop(stopTime + 0.02);

    const entry = { osc, gain };
    activeOscillators.push(entry);

    osc.onended = () => {
      activeOscillators = activeOscillators.filter(item => item !== entry);
    };
  });
}

function drawCircle(activeSet = []) {
  const canvas = document.getElementById("circle");
  if (!canvas) return;

  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  const centerX = canvas.width / 2;
  const centerY = canvas.height / 2;
  const radius = 105;
  const positions = [];

  for (let i = 0; i < 12; i++) {
    const angle = (i / 12) * Math.PI * 2 - Math.PI / 2;
    positions[i] = {
      x: centerX + radius * Math.cos(angle),
      y: centerY + radius * Math.sin(angle)
    };
  }

  ctx.beginPath();
  ctx.arc(centerX, centerY, radius, 0, Math.PI * 2);
  ctx.strokeStyle = "rgba(255, 255, 255, 0.18)";
  ctx.lineWidth = 2;
  ctx.stroke();

  if (activeSet.length > 1) {
    ctx.strokeStyle = "#a78bfa";
    ctx.fillStyle = "#a78bfa";
    ctx.lineWidth = 3;

    for (let i = 0; i < activeSet.length - 1; i++) {
      const from = positions[activeSet[i]];
      const to = positions[activeSet[i + 1]];

      drawArrow(ctx, from.x, from.y, to.x, to.y);
    }
  }

  for (let i = 0; i < 12; i++) {
    const point = positions[i];
    const active = activeSet.includes(i);

    ctx.beginPath();
    ctx.arc(point.x, point.y, active ? 13 : 9, 0, Math.PI * 2);
    ctx.fillStyle = active ? "#a78bfa" : "#334155";
    ctx.fill();

    ctx.fillStyle = "#e5e7eb";
    ctx.font = "13px Arial";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(i, point.x, point.y);
  }
}

function drawArrow(ctx, x1, y1, x2, y2) {
  const headLength = 10;
  const angle = Math.atan2(y2 - y1, x2 - x1);

  const startOffset = 16;
  const endOffset = 18;

  const startX = x1 + Math.cos(angle) * startOffset;
  const startY = y1 + Math.sin(angle) * startOffset;
  const endX = x2 - Math.cos(angle) * endOffset;
  const endY = y2 - Math.sin(angle) * endOffset;

  ctx.beginPath();
  ctx.moveTo(startX, startY);
  ctx.lineTo(endX, endY);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(endX, endY);
  ctx.lineTo(
    endX - headLength * Math.cos(angle - Math.PI / 6),
    endY - headLength * Math.sin(angle - Math.PI / 6)
  );
  ctx.lineTo(
    endX - headLength * Math.cos(angle + Math.PI / 6),
    endY - headLength * Math.sin(angle + Math.PI / 6)
  );
  ctx.closePath();
  ctx.fill();
}

function animateHistory(history) {
  animationId++;
  const currentAnimationId = animationId;

  let index = 0;
  const label = document.getElementById("currentStepLabel");

  function showStep() {
    if (currentAnimationId !== animationId) return;

    const step = history[index];

    if (label) {
      label.textContent = `Step ${index}: ${step.label}  ${formatSequence(step.result)}`;
    }

    drawCircle(step.result);

    index++;

    if (index >= history.length) {
      index = 0;
    }

    setTimeout(showStep, 1500);
  }

  showStep();
}

function generateComposition() {
  try {
    stopPlayback();

    const pitchInput = document.getElementById("pitchInput").value;
    const stepsInput = document.getElementById("stepsInput");
    const steps = Number(stepsInput.value);

    if (!Number.isInteger(steps) || steps < 1 || steps > 32) {
      throw new Error("Number of steps must be an integer between 1 and 32.");
    }

    const initialSequence = parsePitchClasses(pitchInput);
    const composition = buildComposition(initialSequence, steps);
    const midiNotes = pitchClassesToMidi(composition.pitchClasses);

    generatedPitchClasses = composition.pitchClasses;
    generatedMidiNotes = midiNotes;

    renderHistory(composition.history);
    renderOutput(generatedPitchClasses, generatedMidiNotes);
    animateHistory(composition.history);
  } catch (error) {
    renderError(error.message);
  }
}

document.getElementById("generateBtn").addEventListener("click", generateComposition);
document.getElementById("playBtn").addEventListener("click", playComposition);
document.getElementById("stopBtn").addEventListener("click", stopPlayback);
document.getElementById("blogToggle").addEventListener("click", () => {
  document.getElementById("blogPost").classList.toggle("open");
});

generateComposition();
//drawCircle(generatedPitchClasses.slice(0, 4));