const { GoogleGenerativeAI } = require('@google/generative-ai');

/**
 * Predicts student stress levels using Gemini API if configured, otherwise falls back
 * to a sophisticated local scoring algorithm.
 * @param {Object} data - Student data fields.
 * @returns {Promise<Object>} The stress prediction result.
 */
async function predictStress(data) {
  const apiKey = process.env.GEMINI_API_KEY;

  if (apiKey && apiKey.trim() !== '') {
    try {
      return await predictWithGemini(data, apiKey);
    } catch (error) {
      console.error("Gemini API Error, falling back to local predictor:", error);
      return predictLocally(data, true);
    }
  } else {
    return predictLocally(data, false);
  }
}

/**
 * Run stress prediction using Google Gemini API
 */
async function predictWithGemini(data, apiKey) {
  const genAI = new GoogleGenerativeAI(apiKey);
  // Using gemini-2.5-flash as the fast and reliable model for structured outputs
  const model = genAI.getGenerativeModel({ model: 'gemini-2.5-flash' });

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

  const result = await model.generateContent({
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    generationConfig: {
      responseMimeType: "application/json",
      temperature: 0.2
    }
  });

  const responseText = result.response.text();
  return JSON.parse(responseText.trim());
}

/**
 * Run stress prediction using local multi-factor scoring engine
 */
function predictLocally(d, fallbackMode = false) {
  // 1. ACADEMIC LOAD (0-100)
  // Study Hours: ideal is 4-7h. Too low (<2h) means playing catch-up (stress), too high (>10h) means burnout (stress).
  let studyStress = 0;
  if (d.study_hours > 10) studyStress = 25;
  else if (d.study_hours < 2) studyStress = 20;
  else if (d.study_hours > 7) studyStress = 12;
  else studyStress = 5;

  const assignStress = Math.min(d.assignments_pending * 5, 25);
  const examStress = Math.round((100 - d.exam_prep_pct) * 0.25); // 0-25
  const cgpaStress = d.cgpa < 5 ? 25 : (d.cgpa < 7 ? 15 : (d.cgpa < 8.5 ? 5 : 0));
  
  // Attendance stress: low attendance (below 75%) causes stress from shortage rules
  let attendanceStress = 0;
  if (d.attendance < 65) attendanceStress = 25;
  else if (d.attendance < 75) attendanceStress = 18;
  else if (d.attendance < 85) attendanceStress = 8;

  const rawAcademic = studyStress + assignStress + examStress + cgpaStress + attendanceStress;
  const academicScore = Math.min(Math.round((rawAcademic / 125) * 100), 100);

  // 2. SLEEP & HEALTH (0-100)
  const sleepStress = d.sleep_hours < 5 ? 40 : (d.sleep_hours < 6.5 ? 25 : (d.sleep_hours > 9 ? 15 : 0));
  const exerciseStress = d.exercise_hrs_week < 1.5 ? 25 : (d.exercise_hrs_week < 4 ? 12 : 0);
  const screenStress = d.screen_time > 10 ? 20 : (d.screen_time > 7 ? 10 : 0);
  const mealStress = d.meals_per_day === 1 ? 15 : (d.meals_per_day === 2 ? 8 : 0);

  const rawHealth = sleepStress + exerciseStress + screenStress + mealStress;
  const healthScore = Math.min(Math.round((rawHealth / 100) * 100), 100);

  // 3. PSYCHOLOGICAL (0-100)
  // Anxiety (1-10), Social Pressure (1-10), Motivation (1-10)
  const anxietyScore = d.anxiety_level * 10;
  const socialScore = d.social_pressure * 10;
  const motivationStress = (11 - d.motivation) * 10; // low motivation = high stress

  const psychScore = Math.min(Math.round((anxietyScore * 0.45) + (socialScore * 0.35) + (motivationStress * 0.20)), 100);

  // 4. EXTERNAL STRESSORS (0-100)
  // Financial stress (1, 3, 6, 9)
  const financialScore = Math.round(((d.financial_stress - 1) / 8) * 100);

  // Active Stressors
  let stressorsWeight = 0;
  const stressorWeights = {
    'Exam Week': 35,
    'Project Deadline': 25,
    'Placement Pressure': 30,
    'Family Issues': 25,
    'Hostel Problems': 15,
    'Relationship Stress': 20,
    'Health Issues': 25,
    'Part-time Job': 15
  };

  if (d.active_stressors && Array.isArray(d.active_stressors)) {
    d.active_stressors.forEach(s => {
      stressorsWeight += (stressorWeights[s] || 15);
    });
  }
  const activeStressorScore = Math.min(stressorsWeight, 100);
  const externalScore = Math.round((financialScore * 0.4) + (activeStressorScore * 0.6));

  // 5. OVERALL STRESS SCORE
  // Weightings: Academic (35%), Health (20%), Psychological (30%), External (15%)
  let baseScore = (academicScore * 0.35) + (healthScore * 0.20) + (psychScore * 0.30) + (externalScore * 0.15);

  // Non-linear boost: If any single category is critical (> 85), boost the overall stress level
  let boost = 0;
  if (academicScore > 85) boost += 5;
  if (healthScore > 85) boost += 5;
  if (psychScore > 85) boost += 6;
  if (externalScore > 85) boost += 4;

  const stressScore = Math.min(Math.round(baseScore + boost), 100);

  // Determine stress level category
  let stressLevel = 'Moderate';
  if (stressScore <= 30) stressLevel = 'Low';
  else if (stressScore <= 55) stressLevel = 'Moderate';
  else if (stressScore <= 75) stressLevel = 'High';
  else stressLevel = 'Critical';

  // 6. PERSONALIZED SUMMARY
  let summary = "";
  const prefix = fallbackMode ? "[Local AI fallback] " : "";
  
  if (stressLevel === 'Low') {
    summary = `${prefix}Your metrics show you're managing academic and life demands quite well. With study hours at ${d.study_hours}h/day and solid sleep of ${d.sleep_hours}h/day, your stress levels remain low.`;
  } else if (stressLevel === 'Moderate') {
    summary = `${prefix}You are experiencing moderate stress, primarily driven by ${getDominantFactorName(academicScore, healthScore, psychScore, externalScore)}. Maintaining sleep and taking short study breaks will help stabilize your routine.`;
  } else if (stressLevel === 'High') {
    summary = `${prefix}High stress levels detected! Your anxiety is at ${d.anxiety_level}/10 and ${getDominantFactorName(academicScore, healthScore, psychScore, externalScore)} is causing significant pressure. Prompt adjustment in your daily load is recommended.`;
  } else {
    summary = `${prefix}CRITICAL stress risk! With CGPA at ${d.cgpa}, only ${d.sleep_hours}h of sleep, and anxiety at ${d.anxiety_level}/10, you are nearing burnout. We strongly advise seeking guidance or reducing academic/social commitments.`;
  }

  // 7. RECOMMENDATIONS
  const recommendations = getLocalRecommendations(academicScore, healthScore, psychScore, externalScore, d);

  return {
    stress_score: stressScore,
    stress_level: stressLevel,
    summary: summary,
    factors: {
      academic: academicScore,
      health: healthScore,
      psychological: psychScore,
      external: externalScore
    },
    recommendations: recommendations
  };
}

function getDominantFactorName(acad, hlth, psych, ext) {
  const max = Math.max(acad, hlth, psych, ext);
  if (max === acad) return "academic factors (like exam prep and assignments)";
  if (max === hlth) return "health indicators (such as sleep deprivation or screen time)";
  if (max === psych) return "psychological stress (anxiety levels and social pressure)";
  return "external stressors (like financial pressure and active deadlines)";
}

function getLocalRecommendations(acad, hlth, psych, ext, d) {
  const recList = [];

  // Sleep / Health issues
  if (d.sleep_hours < 6.5) {
    recList.push({
      type: "sleep",
      title: "Prioritize Sleep Duration",
      desc: `You are sleeping only ${d.sleep_hours} hours. Aim for a consistent 7-8 hours to allow neural recovery and reduce cortisol spikes.`
    });
  }

  // Study hours overload / efficiency
  if (d.study_hours > 9) {
    recList.push({
      type: "time",
      title: "Prevent Study Burnout",
      desc: `Studying ${d.study_hours}h/day can result in diminishing returns. Use the Pomodoro technique (25m study, 5m break) to boost efficiency.`
    });
  } else if (d.assignments_pending > 5) {
    recList.push({
      type: "study",
      title: "Break Down Assignments",
      desc: `With ${d.assignments_pending} assignments pending, anxiety rises. Break each task into smaller 20-minute chunks and tackle just one first.`
    });
  }

  // Physical exercise
  if (d.exercise_hrs_week < 2) {
    recList.push({
      type: "exercise",
      title: "Incorporate Quick Workouts",
      desc: "Even 15-20 minutes of daily brisk walking or light stretching boosts endorphins and reduces academic anxiety levels."
    });
  }

  // Psychological / Social pressure
  if (d.anxiety_level > 6) {
    recList.push({
      type: "mental",
      title: "Practice Box Breathing",
      desc: "When anxiety hits, try box breathing: inhale for 4 seconds, hold for 4, exhale for 4, hold for 4. Repeat 4 times to calm your nervous system."
    });
  }

  if (d.social_pressure > 6) {
    recList.push({
      type: "social",
      title: "Establish Healthy Boundaries",
      desc: "High social pressure can be draining. Give yourself permission to say 'no' to peer activities during busy academic weeks."
    });
  }

  // External / general wellness
  if (d.screen_time > 8) {
    recList.push({
      type: "break",
      title: "Set Digital Curfews",
      desc: `Your screen time is ${d.screen_time}h. Disconnect all digital devices 45 minutes before sleeping to promote deeper REM cycles.`
    });
  }

  if (d.meals_per_day < 3) {
    recList.push({
      type: "health",
      title: "Fuel Your Body Properly",
      desc: "Skipping meals increases physical stress. Keep healthy snacks like almonds or fruits at your desk during study sessions."
    });
  }

  // Fallbacks if we don't have enough recommendations
  if (recList.length < 4) {
    recList.push({
      type: "mental",
      title: "Campus Support Counseling",
      desc: "Consider booking a session with a campus counselor. They specialize in teaching students stress management strategies."
    });
  }
  if (recList.length < 4) {
    recList.push({
      type: "study",
      title: "Collaborative Study Groups",
      desc: "Study with classmates to share the load. Peer collaboration helps explain complex topics and reduces individual stress."
    });
  }

  // Return exactly 4 recommendations
  return recList.slice(0, 4);
}

module.exports = {
  predictStress
};
