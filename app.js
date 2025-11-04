/* ----------------------------
  Weather Pro App - app.js
  Replace OPENWEATHER_API_KEY with your key
-----------------------------*/
const OPENWEATHER_API_KEY = "f4c074308173a38e4d1c5268c8f1db59"; // <- put your key here
const UNIT_DEFAULT = "metric"; // metric = C, imperial = F
let unit = localStorage.getItem("unit") || UNIT_DEFAULT; // 'metric' or 'imperial'
let map, marker, chart;

// DOM
const cityInput = document.getElementById("cityInput");
const searchBtn = document.getElementById("searchBtn");
const locBtn = document.getElementById("locBtn");
const voiceBtn = document.getElementById("voiceBtn");
const unitToggle = document.getElementById("unitToggle");
const themeToggle = document.getElementById("themeToggle");

const placeEl = document.getElementById("place");
const timeLocalEl = document.getElementById("timeLocal");
const descEl = document.getElementById("desc");
const iconLarge = document.getElementById("iconLarge");
const tempLarge = document.getElementById("tempLarge");
const feelsEl = document.getElementById("feels");
const minmaxEl = document.getElementById("minmax");
const humidityEl = document.getElementById("humidity");
const windEl = document.getElementById("wind");
const pressureEl = document.getElementById("pressure");
const sunriseEl = document.getElementById("sunrise");
const sunsetEl = document.getElementById("sunset");
const moonEl = document.getElementById("moonphase");
const forecastCards = document.getElementById("forecastCards");
const tzEl = document.getElementById("tz");
const coordsEl = document.getElementById("coords");
const favListEl = document.getElementById("favList");
const saveFavBtn = document.getElementById("saveFav");
const alertBanner = document.getElementById("alertBanner");
const alertsExtra = document.getElementById("alertsExtra");
const tempChartCtx = document.getElementById("tempChart").getContext("2d");

const favoritesKey = "weather_pro_favs";
function getFavorites(){ try { return JSON.parse(localStorage.getItem(favoritesKey))||[] } catch(e){return[]}}
function setFavorites(f){ localStorage.setItem(favoritesKey, JSON.stringify(f)) }
function addFavorite(name){ const f=getFavorites(); if(!f.includes(name)){ f.unshift(name); if(f.length>6) f.pop(); setFavorites(f); renderFavs(); } }
function removeFavorite(name){ const f=getFavorites().filter(x=>x!==name); setFavorites(f); renderFavs(); }

function renderFavs(){
  favListEl.innerHTML = "";
  getFavorites().forEach(name=>{
    const b = document.createElement("button");
    b.className="fav-btn";
    b.textContent = name;
    b.onclick = ()=> { cityInput.value = name; fetchByCity(name); }
    b.oncontextmenu = (e)=>{ e.preventDefault(); removeFavorite(name); }
    favListEl.appendChild(b);
  });
}
renderFavs();

/* ---------------------
  Helpers
----------------------*/
function kToC(k){ return (k - 273.15) }
function cToF(c){ return c * 9/5 + 32 }
function fmtTemp(v){ // display based on unit
  if (unit === "metric") return `${Math.round(v)}°C`;
  return `${Math.round(cToF(v))}°F`;
}

function iconFor(main, id){
  main = main.toLowerCase();
  if(main.includes("cloud")) return "☁️";
  if(main.includes("rain")) return "🌧️";
  if(main.includes("drizzle")) return "🌦️";
  if(main.includes("snow")) return "❄️";
  if(main.includes("thunder")) return "⛈️";
  if(main.includes("clear")) return "☀️";
  return "🌤️";
}

// Moon phase simple algorithm (returns text and emoji)
function moonPhaseText(d){
  // d = Date object (UTC)
  const year = d.getUTCFullYear();
  const month = d.getUTCMonth() + 1;
  const day = d.getUTCDate();
  // Conway's algorithm for moon phase (approx)
  let r = year % 100;
  r %= 19;
  if (r > 9) r -= 19;
  r = ((r * 11) % 30) + month + day;
  if (month < 3) r += 2;
  let phase = (r < 0) ? r + 30 : r;
  if (phase < 7) return {text:"New Moon", emoji:"🌑"};
  if (phase < 14) return {text:"First Quarter", emoji:"🌓"};
  if (phase < 21) return {text:"Full Moon", emoji:"🌕"};
  return {text:"Last Quarter", emoji:"🌗"};
}

function formatTime(unix, tzOffset){
  const d = new Date((unix + (tzOffset || 0)) * 1000);
  return d.toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'});
}

function unixToLocalString(unix, tzOffset){
  const d = new Date((unix + tzOffset) * 1000);
  return d.toLocaleString();
}

function showAlert(msg, timeout=6000){
  alertBanner.style.display = "block";
  alertBanner.textContent = msg;
  setTimeout(()=> alertBanner.style.display = "none", timeout);
}

/* ---------------------
  Map init
----------------------*/
function initMap(){
  map = L.map('map', { zoomControl:false }).setView([20.5937,78.9629], 4); // India center as default
  L.tileLayer(`https://tile.openweathermap.org/map/temp_new/{z}/{x}/{y}.png?appid=${OPENWEATHER_API_KEY}`, {
    attribution: '&copy; OpenWeatherMap',
    maxZoom: 10
  }).addTo(map);
}
initMap();

/* ---------------------
  Chart init
----------------------*/
function initChart(labels=[], dataArr=[]){
  if(chart) chart.destroy();
  chart = new Chart(tempChartCtx, {
    type:'line',
    data:{
      labels,
      datasets:[{
        label: `Temperature (${unit === 'metric' ? '°C' : '°F'})`,
        data: dataArr,
        tension:0.3,
        fill:true,
        backgroundColor: 'rgba(0,212,255,0.12)',
        borderColor: 'rgba(0,212,255,0.9)',
        pointRadius:4
      }]
    },
    options:{
      responsive:true,
      plugins:{legend:{display:false}},
      scales:{
        y:{beginAtZero:false}
      }
    }
  });
}

/* ---------------------
  Fetch functions
----------------------*/
async function fetchByCity(q){
  if(!q) return;
  try{
    const unitParam = unit === "metric" ? "metric" : "imperial";
    const res = await fetch(`https://api.openweathermap.org/data/2.5/weather?q=${encodeURIComponent(q)}&appid=${OPENWEATHER_API_KEY}&units=${unitParam}`);
    const data = await res.json();
    if(data.cod && (data.cod === "404" || data.cod === 404)) { showAlert("City not found"); return; }
    handleCurrentData(data);
    fetchForecast(data.coord.lat, data.coord.lon);
    updateMap(data.coord.lat, data.coord.lon);
    addFavorite(q);
  }catch(e){ console.error(e); showAlert("Failed to fetch city weather") }
}

async function fetchByCoords(lat, lon){
  try{
    const unitParam = unit === "metric" ? "metric" : "imperial";
    const res = await fetch(`https://api.openweathermap.org/data/2.5/weather?lat=${lat}&lon=${lon}&appid=${OPENWEATHER_API_KEY}&units=${unitParam}`);
    const data = await res.json();
    handleCurrentData(data);
    fetchForecast(lat, lon);
    updateMap(lat, lon);
  }catch(e){ console.error(e); showAlert("Failed to fetch location weather") }
}

async function fetchForecast(lat, lon){
  try{
    const unitParam = unit === "metric" ? "metric" : "imperial";
    const res = await fetch(`https://api.openweathermap.org/data/2.5/forecast?lat=${lat}&lon=${lon}&appid=${OPENWEATHER_API_KEY}&units=${unitParam}`);
    const forecast = await res.json();
    // Show alerts if present (some endpoints only)
    if(forecast.city) tzEl.textContent = forecast.city.timezone ? `UTC ${forecast.city.timezone/3600}` : forecast.city.name;
    coordsEl.textContent = `${lat.toFixed(3)}, ${lon.toFixed(3)}`;

    // extract noon entries or one per day (take every 8th from 0 to 39)
    const daily = [];
    for (let i=0;i<forecast.list.length;i++){
      const item = forecast.list[i];
      // pick 12:00:00 if possible
      if(item.dt_txt.includes("12:00:00")) daily.push(item);
    }
    // fallback: pick every 8th
    if(daily.length===0){
      for(let i=0;i<forecast.list.length;i+=8) daily.push(forecast.list[i]);
    }
    renderForecastCards(daily);
    renderChart(daily);
    // alerts: some APIs provide alerts, show extra
    if(forecast.alerts && forecast.alerts.length){
      alertsExtra.innerHTML = `<div class="muted">ALERTS:</div>` + forecast.alerts.map(a=>`<div>${a.event}: ${a.description}</div>`).join("");
    } else alertsExtra.innerHTML = "";
  }catch(e){ console.error(e); showAlert("Failed to fetch forecast"); }
}

/* ---------------------
  Renderers
----------------------*/
function handleCurrentData(data){
  const name = `${data.name}, ${data.sys.country}`;
  placeEl.textContent = name;
  descEl.textContent = data.weather[0].description;
  iconLarge.textContent = iconFor(data.weather[0].main, data.weather[0].id);

  tempLarge.textContent = unit === "metric" ? `${Math.round(data.main.temp)}°C` : `${Math.round(data.main.temp)}°F`;
  feelsEl.textContent = `Feels: ${unit === "metric" ? Math.round(data.main.feels_like)+'°C' : Math.round(data.main.feels_like)+'°F'}`;
  minmaxEl.textContent = `Min ${Math.round(data.main.temp_min)}° / Max ${Math.round(data.main.temp_max)}°`;

  humidityEl.textContent = `${data.main.humidity}%`;
  windEl.textContent = `${data.wind.speed} m/s`;
  pressureEl.textContent = `${data.main.pressure} hPa`;

  sunriseEl.textContent = formatTime(data.sys.sunrise, data.timezone);
  sunsetEl.textContent = formatTime(data.sys.sunset, data.timezone);

  const moon = moonPhaseText(new Date()); // approximate
  moonEl.textContent = `${moon.emoji} ${moon.text}`;

  timeLocalEl.textContent = new Date().toLocaleString();
  // show alerts if any
  if(data.alerts && data.alerts.length){ showAlert(data.alerts[0].description, 10000) }
  // update coords
  coordsEl.textContent = `${data.coord.lat.toFixed(3)}, ${data.coord.lon.toFixed(3)}`;
}

function renderForecastCards(daily){
  forecastCards.innerHTML = "";
  const temps = [], labels = [];
  daily.forEach(d=>{
    const date = new Date(d.dt * 1000);
    const day = date.toLocaleDateString(undefined, {weekday:'short', month:'short', day:'numeric'});
    const icon = iconFor(d.weather[0].main);
    const tmin = Math.round(d.main.temp_min), tmax = Math.round(d.main.temp_max);
    const html = document.createElement("div");
    html.className = 'forecast-card';
    html.innerHTML = `<div style="font-size:18px">${day}</div>
                      <div style="font-size:28px">${icon}</div>
                      <div style="margin-top:6px">${tmin}° - ${tmax}°</div>
                      <div class="muted" style="margin-top:6px">${d.weather[0].description}</div>`;
    forecastCards.appendChild(html);

    temps.push(Math.round(d.main.temp));
    labels.push(day);
  });
  // init chart
  initChart(labels, temps);
}

function renderChart(daily){
  const labels = daily.map(d => new Date(d.dt * 1000).toLocaleDateString(undefined, {weekday:'short'}));
  const dataArr = daily.map(d => Math.round(d.main.temp));
  initChart(labels, dataArr);
}

/* ---------------------
  Map update
----------------------*/
function updateMap(lat, lon){
  if(!map) initMap();
  map.setView([lat,lon], 7);
  if(marker) marker.setLatLng([lat,lon]);
  else marker = L.marker([lat,lon]).addTo(map);
}

/* ---------------------
  Events
----------------------*/
searchBtn.addEventListener("click", ()=> {
  const q = cityInput.value.trim();
  if(!q) { showAlert("Type a city to search"); return; }
  fetchByCity(q);
});
cityInput.addEventListener("keyup", (e)=> { if(e.key === "Enter") searchBtn.click(); });

locBtn.addEventListener("click", ()=> {
  if(navigator.geolocation){
    navigator.geolocation.getCurrentPosition(pos=>{
      fetchByCoords(pos.coords.latitude, pos.coords.longitude);
    }, ()=> { showAlert("Location permission denied") });
  } else showAlert("Geolocation not supported");
});

saveFavBtn.addEventListener("click", ()=> {
  const v = cityInput.value.trim();
  if(v) addFavorite(v);
  else showAlert("Search a city then save");
});

unitToggle.addEventListener("click", ()=> {
  unit = (unit === "metric") ? "imperial" : "metric";
  localStorage.setItem("unit", unit);
  unitToggle.textContent = (unit === "metric") ? "°C" : "°F";
  // re-fetch current displayed city
  const currentCity = placeEl.textContent.split(",")[0];
  if(currentCity && currentCity !== "—") fetchByCity(currentCity);
});

themeToggle.addEventListener("click", ()=> {
  document.body.classList.toggle("dark");
  themeToggle.textContent = document.body.classList.contains("dark") ? "☀️" : "🌙";
});

// Voice search (optional)
voiceBtn.addEventListener("click", ()=> {
  if(!('webkitSpeechRecognition' in window) && !('SpeechRecognition' in window)){
    showAlert("Speech Recognition not supported");
    return;
  }
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  const rec = new SpeechRecognition();
  rec.lang = 'en-US';
  rec.interimResults = false;
  rec.maxAlternatives = 1;
  rec.start();
  rec.onresult = (e)=> {
    const text = e.results[0][0].transcript;
    cityInput.value = text;
    fetchByCity(text);
  };
  rec.onerror = ()=> showAlert("Voice recognition failed");
});

/* ---------------------
  Auto-load: try geolocation then last city
----------------------*/
async function autoLoad(){
  renderFavs();
  // set unit button text
  unitToggle.textContent = (unit === "metric") ? "°C" : "°F";
  // try geolocation first
  if(navigator.geolocation){
    navigator.geolocation.getCurrentPosition(async pos=>{
      await fetchByCoords(pos.coords.latitude, pos.coords.longitude);
    }, async ()=> {
      // on fail, try stored city
      const stored = localStorage.getItem("last_city");
      if(stored) { cityInput.value = stored; await fetchByCity(stored); }
    }, {timeout:6000});
  } else {
    const stored = localStorage.getItem("last_city");
    if(stored) { cityInput.value = stored; await fetchByCity(stored); }
  }
}
autoLoad();

/* ---------------------
  Save last searched city
----------------------*/
function rememberCity(name){
  if(!name) return;
  localStorage.setItem("last_city", name);
}

/* ---------------------
  Hook into fetchByCity to remember
----------------------*/
const origFetchByCity = fetchByCity;
fetchByCity = async function(q){
  await origFetchByCity(q);
  rememberCity(q);
}

/* ---------------------
  End of app.js
----------------------*/
