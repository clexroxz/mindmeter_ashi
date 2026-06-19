const API_URL = "/api/predict";
let history = [];
let radarChart = null;
let stepTimers = [];

// SLIDER CONFIGURATION MAP
const sliderMap = {
  study: { id: 's-study', val: 'v-study' },
  assign: { id: 's-assign', val: 'v-assign' },
  exam: { id: 's-exam', val: 'v-exam' },
  cgpa: { id: 's-cgpa', val: 'v-cgpa' },
  sleep: { id: 's-sleep', val: 'v-sleep' },
  exercise: { id: 's-exercise', val: 'v-exercise' },
  screen: { id: 's-screen', val: 'v-screen' },
  meals: { id: 's-meals', val: 'v-meals' },
  anxiety: { id: 's-anxiety', val: 'v-anxiety' },
  social: { id: 's-social', val: 'v-social' },
  motivation: { id: 's-motivation', val: 'v-motivation' }
};

// INITIALIZATION
document.addEventListener('DOMContentLoaded', () => {
  // Initialize slider tracks and inputs
  Object.keys(sliderMap).forEach(key => {
    const s = sliderMap[key];
    const el = document.getElementById(s.id);
    if (el) {
      el.addEventListener('input', () => {
        document.getElementById(s.val).textContent = el.value;
        updateTrack(s.id);
      });
      updateTrack(s.id);
    }
  });

  // Stressors multi-selection
  document.querySelectorAll('.check-item').forEach(item => {
    item.addEventListener('click', () => {
      item.classList.toggle('active');
    });
  });

  // Action button click
  const predictBtn = document.getElementById('predict-btn');
  if (predictBtn) {
    predictBtn.addEventListener('click', runPrediction);
  }

  // Load history from localStorage
  loadLocalHistory();

  // Initialize Settings Modal UI
  initSettingsModal();

  // Test server/client connectivity on load to display appropriate model indicator
  checkConnection();
});

// SLIDER TRACK GRADIENT HELPER
function updateTrack(id) {
  const el = document.getElementById(id);
  if (!el) return;
  const pct = ((el.value - el.min) / (el.max - el.min)) * 100;
  el.style.background = `linear-gradient(to right, var(--accent) ${pct}%, rgba(255,255,255,0.08) ${pct}%)`;
}

// INITIALIZE SETTINGS MODAL INTERFACE
function initSettingsModal() {
  const modal = document.getElementById('settings-modal');
  const btn = document.getElementById('settings-btn');
  const close = document.getElementById('settings-modal-close');
  const input = document.getElementById('api-key-input');
  const togglePass = document.getElementById('toggle-password-btn');
  const saveBtn = document.getElementById('settings-save-btn');
  const clearBtn = document.getElementById('settings-clear-btn');

  if (!modal || !btn) return;

  // Load stored key on load
  const savedKey = localStorage.getItem('mindmeter_gemini_key');
  if (savedKey) {
    input.value = savedKey;
  }

  // Open modal
  btn.addEventListener('click', () => {
    modal.classList.add('active');
  });

  // Close modal
  const closeModal = () => modal.classList.remove('active');
  close.addEventListener('click', closeModal);
  modal.addEventListener('click', (e) => {
    if (e.target === modal) closeModal();
  });

  // Toggle password visibility
  togglePass.addEventListener('click', () => {
    const isPass = input.type === 'password';
    input.type = isPass ? 'text' : 'password';
    togglePass.textContent = isPass ? '🔒' : '👁️';
  });

  // Save Settings
  saveBtn.addEventListener('click', () => {
    const key = input.value.trim();
    if (key) {
      localStorage.setItem('mindmeter_gemini_key', key);
      showToast('API Key saved successfully!', '⚙️');
    } else {
      localStorage.removeItem('mindmeter_gemini_key');
      showToast('API Key removed.', '⚙️');
    }
    closeModal();
    checkConnection();
  });

  // Clear Settings
  clearBtn.addEventListener('click', () => {
    input.value = '';
    localStorage.removeItem('mindmeter_gemini_key');
    showToast('API Key cleared.', '⚙️');
    closeModal();
    checkConnection();
  });
}

// CHECK BACKEND CONNECTIVITY AND STATUS
async function checkConnection() {
  const badge = document.querySelector('.nav-badge');
  const engineStat = document.getElementById('engine-mode-stat');
  
  // Check if a client-side Gemini key is stored
  const localKey = localStorage.getItem('mindmeter_gemini_key');
  if (localKey && localKey.trim() !== '') {
    badge.textContent = "Browser AI Mode";
    badge.style.borderColor = "var(--accent2)";
    badge.style.color = "var(--accent2)";
    badge.style.background = "rgba(167, 139, 250, 0.08)";
    engineStat.textContent = "GEMINI CLIENT";
    return;
  }

  try {
    const res = await fetch('/api/predict', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ test: true })
    });
    
    if (res.status === 200) {
      badge.textContent = "Server Online";
      badge.style.borderColor = "var(--green)";
      badge.style.color = "var(--green)";
      badge.style.background = "rgba(52, 211, 153, 0.08)";
      engineStat.textContent = "AI / LOCAL";
    }
  } catch (e) {
    badge.textContent = "Offline Modality";
    badge.style.borderColor = "var(--orange)";
    badge.style.color = "var(--orange)";
    badge.style.background = "rgba(251, 146, 96, 0.08)";
    engineStat.textContent = "OFFLINE MODEL";
  }
}

// COLLECT DATA FROM FRONTEND INPUTS
function collectData() {
  const activeStressors = [];
  document.querySelectorAll('.check-item.active .check-text').forEach(el => {
    activeStressors.push(el.textContent);
  });

  return {
    study_hours: parseFloat(document.getElementById('s-study').value),
    assignments_pending: parseInt(document.getElementById('s-assign').value),
    exam_prep_pct: parseInt(document.getElementById('s-exam').value),
    cgpa: parseFloat(document.getElementById('s-cgpa').value),
    sleep_hours: parseFloat(document.getElementById('s-sleep').value),
    exercise_hrs_week: parseFloat(document.getElementById('s-exercise').value),
    screen_time: parseFloat(document.getElementById('s-screen').value),
    meals_per_day: parseInt(document.getElementById('s-meals').value),
    anxiety_level: parseInt(document.getElementById('s-anxiety').value),
    social_pressure: parseInt(document.getElementById('s-social').value),
    motivation: parseInt(document.getElementById('s-motivation').value),
    semester: parseInt(document.getElementById('sem').value),
    course: document.getElementById('course').value,
    attendance: parseInt(document.getElementById('attendance').value),
    financial_stress: parseInt(document.getElementById('financial').value),
    active_stressors: activeStressors
  };
}

// RUN ANALYST PREDICTION PIPELINE
async function runPrediction() {
  const btn = document.getElementById('predict-btn');
  btn.disabled = true;
  document.getElementById('loading').classList.add('active');
  showLoadingSteps();

  const data = collectData();

  // Check if we have a client-side Gemini key
  const localKey = localStorage.getItem('mindmeter_gemini_key');
  if (localKey && localKey.trim() !== '') {
    try {
      const result = await predictWithGeminiClient(data, localKey);
      renderResults(result);
      showToast('Client-side AI analysis complete!', '✦');
      return;
    } catch (error) {
      console.error('Client-side Gemini API error, falling back to local client model:', error);
      const result = localClientFallback(data);
      renderResults(result);
      showToast('API failed. Local model used.', '⚠️');
      return;
    } finally {
      document.getElementById('loading').classList.remove('active');
      btn.disabled = false;
    }
  }

  try {
    const res = await fetch(API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(data)
    });

    if (!res.ok) throw new Error('API server returned error status.');
    
    const result = await res.json();
    renderResults(result);
    showToast('Analysis completed successfully!', '🎯');
  } catch (error) {
    console.error('Server connection error:', error);
    // Use client-side fallback
    const result = localClientFallback(data);
    renderResults(result);
    showToast('Offline fallback calculations used.', '⚠️');
  } finally {
    document.getElementById('loading').classList.remove('active');
    btn.disabled = false;
  }
}

// CLIENT-SIDE GEMINI API ENGINE (DIRECT BROWSER REQUESTS)
async function predictWithGeminiClient(data, apiKey) {
  const activeStressorsStr = data.active_stressors && data.active_stressors.length > 0 
    ? data.active_stressors.join(', ') 
    : 'None';

  const prompt = `You are an expert psychologist and data scientist specializing in student mental health. 
Analyze the following student data and predict their academic stress level.

STUDENT DATA:
- Study Hours/Day: ${data.study_hours} hrs
- Assignments Pending: ${data.assignments_pending}
- Exam Preparation: ${data.exam_prep_pct}% complete
- CGPA: ${data.cgpa}/10
- Sleep: ${data.sleep_hours} hrs/day
- Exercise: ${data.exercise_hrs_week} hrs/week
- Screen Time: ${data.screen_time} hrs/day
- Meals/Day: ${data.meals_per_day}
- Anxiety Level: ${data.anxiety_level}/10
- Social Pressure: ${data.social_pressure}/10
- Motivation: ${data.motivation}/10
- Semester: ${data.semester}
- Course/Major: ${data.course}
- Attendance Level: ${data.attendance}%
- Financial Stress: ${data.financial_stress}/10
- Active Stressors: ${activeStressorsStr}

Based on this data, compute:
1. An overall stress_score (0 to 100).
2. A stress_level (Low [0-30], Moderate [31-55], High [56-75], Critical [76-100]).
3. A personalized summary (2 sentences) explaining key specific contributors (cite their numbers directly, e.g. sleep hours or anxiety level).
4. Sub-factor stress breakdowns (0 to 100) for: academic, health, psychological, external.
5. Exactly 4 actionable, highly tailored recommendations based on their weakest areas (each with a type from: sleep, exercise, study, mental, social, health, time, break).

Return ONLY a JSON object matching this structure:
{
  "stress_score": <number 0-100>,
  "stress_level": "Low|Moderate|High|Critical",
  "summary": "String",
  "factors": {
    "academic": <number 0-100>,
    "health": <number 0-100>,
    "psychological": <number 0-100>,
    "external": <number 0-100>
  },
  "recommendations": [
    {"type": "sleep|exercise|study|mental|social|health|time|break", "title": "String", "desc": "String"},
    {"type": "...", "title": "...", "desc": "..."},
    {"type": "...", "title": "...", "desc": "..."},
    {"type": "...", "title": "...", "desc": "..."}
  ]
}`;

  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      contents: [{
        parts: [{
          text: prompt
        }]
      }],
      generationConfig: {
        responseMimeType: "application/json",
        temperature: 0.2
      }
    })
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Gemini API request failed: ${res.status} - ${errText}`);
  }

  const json = await res.json();
  const textResponse = json.candidates[0].content.parts[0].text;
  return JSON.parse(textResponse.trim());
}

// RENDER ALL DATA TO INTERFACE
function renderResults(result) {
  const levelClassMap = { 'Low': 'low', 'Moderate': 'moderate', 'High': 'high', 'Critical': 'critical' };
  const lc = levelClassMap[result.stress_level] || 'moderate';

  // 1. Update Gauge Meter
  updateGauge(result.stress_score, result.stress_level, lc);

  // 2. AI Insight block
  const aiBox = document.getElementById('ai-box');
  const aiText = document.getElementById('ai-insight-text');
  aiText.textContent = result.summary;
  aiBox.classList.add('visible');

  // 3. Render Progress Bars
  updateFactorBars(result.factors);

  // 4. Render Radar Chart
  updateRadarChart(result.factors);

  // 5. Render recommendations
  renderRecommendations(result.recommendations);

  // 6. Update Recent History log
  saveToHistory(result.stress_score, result.stress_level, lc);
}

// UPDATE CIRCULAR GAUGE METER
function updateGauge(score, level, levelClass) {
  const pct = score / 100;
  const arcLen = 283;
  const offset = arcLen - (pct * arcLen);
  document.getElementById('gauge-arc').style.strokeDashoffset = offset;

  const angle = -90 + (pct * 180);
  document.getElementById('gauge-needle').style.transform = `rotate(${angle}deg)`;

  const scoreText = document.getElementById('gauge-score');
  scoreText.textContent = score;
  scoreText.className = 'gauge-score-text level-' + levelClass;

  const levelText = document.getElementById('gauge-level');
  levelText.textContent = level;
  levelText.className = 'gauge-level-text level-' + levelClass;
}

// UPDATE FACTOR BARS AND COLORS
function updateFactorBars(factors) {
  const list = [
    { id: 'academic', val: factors.academic },
    { id: 'health', val: factors.health },
    { id: 'psych', val: factors.psychological || factors.psych },
    { id: 'external', val: factors.external }
  ];

  list.forEach(item => {
    const textEl = document.getElementById('fp-' + item.id);
    const fillEl = document.getElementById('fb-' + item.id);
    
    if (textEl && fillEl) {
      textEl.textContent = Math.round(item.val) + '%';
      
      // Determine color classes
      let fillClass = 'fill-moderate';
      if (item.val <= 30) fillClass = 'fill-low';
      else if (item.val <= 55) fillClass = 'fill-moderate';
      else if (item.val <= 75) fillClass = 'fill-high';
      else fillClass = 'fill-critical';

      fillEl.className = 'bar-fill ' + fillClass;
      
      // Set width via timeout to trigger transition
      setTimeout(() => {
        fillEl.style.width = item.val + '%';
      }, 50);
    }
  });

  document.getElementById('factors-wrap').style.display = 'block';
}

// INITIALIZE / UPDATE CHART.JS RADAR
function updateRadarChart(factors) {
  const ctx = document.getElementById('radarChart');
  document.getElementById('chart-wrap').classList.add('visible');

  const acadVal = factors.academic;
  const healthVal = factors.health;
  const psychVal = factors.psychological || factors.psych;
  const extVal = factors.external;

  if (radarChart) {
    radarChart.data.datasets[0].data = [acadVal, healthVal, psychVal, extVal];
    radarChart.update();
    return;
  }

  // Generate new radar chart
  radarChart = new Chart(ctx, {
    type: 'radar',
    data: {
      labels: ['Academic Load', 'Sleep & Health', 'Psychological', 'External Stress'],
      datasets: [{
        label: 'Stress Impact %',
        data: [acadVal, healthVal, psychVal, extVal],
        backgroundColor: 'rgba(108, 143, 255, 0.15)',
        borderColor: '#6c8fff',
        pointBackgroundColor: '#a78bfa',
        pointBorderColor: '#ffffff',
        pointBorderWidth: 1.5,
        pointRadius: 3.5,
        borderWidth: 2,
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            label: function(context) {
              return `${context.label}: ${context.raw}%`;
            }
          }
        }
      },
      scales: {
        r: {
          angleLines: { color: 'rgba(255, 255, 255, 0.08)' },
          grid: { color: 'rgba(255, 255, 255, 0.08)' },
          pointLabels: {
            color: '#8a90a8',
            font: { family: 'DM Sans', size: 10, weight: '500' }
          },
          ticks: {
            color: 'rgba(138, 144, 168, 0.7)',
            backdropColor: 'transparent',
            font: { size: 9 },
            stepSize: 20
          },
          min: 0,
          max: 100
        }
      }
    }
  });
}

// RENDER RECOMMENDATIONS ITEMS
const recIcons = {
  sleep: { icon: '😴', bg: 'rgba(34,211,238,0.08)', color: 'var(--cyan)' },
  exercise: { icon: '🏃', bg: 'rgba(52,211,153,0.08)', color: 'var(--green)' },
  study: { icon: '📚', bg: 'rgba(108,143,255,0.08)', color: 'var(--accent)' },
  mental: { icon: '🧘', bg: 'rgba(167,139,250,0.08)', color: 'var(--accent2)' },
  social: { icon: '👥', bg: 'rgba(251,191,36,0.08)', color: 'var(--yellow)' },
  health: { icon: '🥗', bg: 'rgba(52,211,153,0.08)', color: 'var(--green)' },
  time: { icon: '⏰', bg: 'rgba(248,113,113,0.08)', color: 'var(--red)' },
  break: { icon: '☕', bg: 'rgba(251,146,60,0.08)', color: 'var(--orange)' },
};

function renderRecommendations(recs) {
  const container = document.getElementById('recs-list');
  if (!container) return;

  container.innerHTML = '';
  recs.forEach((r, i) => {
    const meta = recIcons[r.type] || recIcons['mental'];
    const div = document.createElement('div');
    div.className = 'rec-item';
    div.style.animationDelay = (i * 0.08) + 's';
    div.innerHTML = `
      <div class="rec-icon" style="background:${meta.bg}; color:${meta.color}">${meta.icon}</div>
      <div class="rec-text"><strong>${r.title}</strong> — ${r.desc}</div>
    `;
    container.appendChild(div);
  });
}

// ASYNC LOADING OVERLAY ANIMATOR
function showLoadingSteps() {
  ['ls1', 'ls2', 'ls3'].forEach(id => {
    document.getElementById(id).classList.remove('visible');
  });
  stepTimers.forEach(clearTimeout);
  stepTimers = [];

  stepTimers.push(setTimeout(() => document.getElementById('ls1').classList.add('visible'), 100));
  stepTimers.push(setTimeout(() => document.getElementById('ls2').classList.add('visible'), 1000));
  stepTimers.push(setTimeout(() => document.getElementById('ls3').classList.add('visible'), 2100));
}

// TOAST NOTIFICATIONS HELPER
function showToast(msg, icon = '✓') {
  const t = document.getElementById('toast');
  if (!t) return;
  t.innerHTML = `<span>${icon}</span> ${msg}`;
  t.classList.add('show');
  setTimeout(() => t.classList.remove('show'), 3000);
}

// LOCAL STORAGE RECENT LOGS HISTORY
function saveToHistory(score, level, levelClass) {
  const time = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const entry = { score, level, levelClass, time };
  
  history.unshift(entry);
  if (history.length > 4) history.pop();
  
  localStorage.setItem('mindmeter_history', JSON.stringify(history));
  renderHistoryUI();
}

function loadLocalHistory() {
  const saved = localStorage.getItem('mindmeter_history');
  if (saved) {
    try {
      history = JSON.parse(saved);
      renderHistoryUI();
    } catch (e) {
      history = [];
    }
  }
}

function renderHistoryUI() {
  const card = document.getElementById('history-card');
  const list = document.getElementById('history-list');
  if (!card || !list) return;

  if (history.length === 0) {
    card.style.display = 'none';
    return;
  }

  card.style.display = 'block';
  list.innerHTML = '';
  
  history.forEach(h => {
    const div = document.createElement('div');
    div.className = 'history-item';
    div.innerHTML = `
      <div class="history-dot dot-${h.levelClass}"></div>
      <div class="history-name">${h.time}</div>
      <div class="history-score level-${h.levelClass}">${h.score}</div>
      <div style="font-size:11px; color:var(--muted); margin-left:4px">${h.level}</div>
    `;
    list.appendChild(div);
  });
}

// CLIENT-SIDE LOCAL FALLBACK ENGINE (In case the backend server itself fails to respond)
function localClientFallback(d) {
  let studyStress = d.study_hours > 10 ? 25 : (d.study_hours < 2 ? 20 : (d.study_hours > 7 ? 12 : 5));
  const assignStress = Math.min(d.assignments_pending * 5, 25);
  const examStress = Math.round((100 - d.exam_prep_pct) * 0.25);
  const cgpaStress = d.cgpa < 5 ? 25 : (d.cgpa < 7 ? 15 : (d.cgpa < 8.5 ? 5 : 0));
  let attendanceStress = d.attendance < 65 ? 25 : (d.attendance < 75 ? 18 : (d.attendance < 85 ? 8 : 0));

  const acadScore = Math.min(Math.round(((studyStress + assignStress + examStress + cgpaStress + attendanceStress) / 125) * 100), 100);

  const sleepStress = d.sleep_hours < 5 ? 40 : (d.sleep_hours < 6.5 ? 25 : (d.sleep_hours > 9 ? 15 : 0));
  const exerciseStress = d.exercise_hrs_week < 1.5 ? 25 : (d.exercise_hrs_week < 4 ? 12 : 0);
  const screenStress = d.screen_time > 10 ? 20 : (d.screen_time > 7 ? 10 : 0);
  const mealStress = d.meals_per_day === 1 ? 15 : (d.meals_per_day === 2 ? 8 : 0);

  const healthScore = Math.min(Math.round(((sleepStress + exerciseStress + screenStress + mealStress) / 100) * 100), 100);

  const psychScore = Math.min(Math.round((d.anxiety_level * 4.5) + (d.social_pressure * 3.5) + ((11 - d.motivation) * 2.0)), 100);

  const financialScore = Math.round(((d.financial_stress - 1) / 8) * 100);
  let stressorsWeight = 0;
  const stressorWeights = { 'Exam Week': 35, 'Project Deadline': 25, 'Placement Pressure': 30, 'Family Issues': 25, 'Hostel Problems': 15, 'Relationship Stress': 20, 'Health Issues': 25, 'Part-time Job': 15 };
  d.active_stressors.forEach(s => { stressorsWeight += (stressorWeights[s] || 15); });
  const externalScore = Math.round((financialScore * 0.4) + (Math.min(stressorsWeight, 100) * 0.6));

  const baseScore = (acadScore * 0.35) + (healthScore * 0.20) + (psychScore * 0.30) + (externalScore * 0.15);
  let boost = 0;
  if (acadScore > 85) boost += 5;
  if (healthScore > 85) boost += 5;
  if (psychScore > 85) boost += 6;
  const stressScore = Math.min(Math.round(baseScore + boost), 100);

  const stressLevel = stressScore <= 30 ? 'Low' : stressScore <= 55 ? 'Moderate' : stressScore <= 75 ? 'High' : 'Critical';
  
  const recs = [
    { type: 'sleep', title: 'Prioritize Sleep Duration', desc: `Sleep is currently below optimal. Adjust your bedtime to secure at least 7-8 hours daily.` },
    { type: 'time', title: 'Time-Block Study Sessions', desc: 'Break assignments into specific, dedicated Pomodoro intervals to prevent mental fatigue.' },
    { type: 'exercise', title: 'Engage in Short Workouts', desc: 'Brisk walking or cardiovascular workouts for 20 minutes will immediately down-regulate cortisol.' },
    { type: 'mental', title: 'Practice Box Breathing', desc: 'Try box breathing techniques (4-4-4-4) when dealing with stress triggers to stabilize heart rate.' }
  ];

  return {
    stress_score: stressScore,
    stress_level: stressLevel,
    summary: `[Client Fallback] Local model estimation calculated your stress at ${stressScore}/100, categorized as ${stressLevel.toLowerCase()}. Highest factor is academic load.`,
    factors: { academic: acadScore, health: healthScore, psychological: psychScore, external: externalScore },
    recommendations: recs
  };
}
