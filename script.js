// ================= CONFIG =================

const BANGALORE = [12.9716,77.5946];

const OSRM_SERVICE = 'https://router.project-osrm.org/route/v1';

const NOMINATIM = 'https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=in&q=';


// ================= SAMPLE STATIONS =================

const STATIONS = [

{ name: "MG Road EV FastCharge (120kW)", type:"EV", lat:12.9754, lng:77.6059 },

{ name: "Indiranagar IOCL", type:"Petrol", lat:12.9719, lng:77.6412 },

{ name: "Koramangala EV Hub", type:"EV", lat:12.9352, lng:77.6245 },

{ name: "Shell - Hosur Rd", type:"Petrol", lat:12.9348, lng:77.6242 },

{ name: "Whitefield EV Charge", type:"EV", lat:12.9695, lng:77.7500 },

{ name: "Hebbal Indian Oil", type:"Petrol", lat:13.0358, lng:77.5897 },

{ name: "Yelahanka EV Point", type:"EV", lat:13.1010, lng:77.5960 },

{ name: "BTM Petrol Pump", type:"Petrol", lat:12.9151, lng:77.6100 }

];


// ================= STATE =================

let map, routeLine, routeCoords = [], carMarker, stationLayer, startMarker, endMarker;

let vehicle = "EV";


// ================= ELEMENTS =================

const $ = s => document.querySelector(s);

const fuelSlider = $("#fuelLevel");

const fuelLabel  = $("#fuelLabel");

const statusChip = $("#status");

const toast      = $("#toast");

const toastText  = $("#toastText");


// ================= MAP INIT =================

function initMap(){

  map = L.map('map', { zoomControl: false }).setView(BANGALORE, 12);

  L.control.zoom({ position: 'bottomright' }).addTo(map);

  L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png',{
    maxZoom: 19,
    attribution:'© OpenStreetMap contributors'
  }).addTo(map);

  stationLayer = L.layerGroup().addTo(map);

  addStations();

}


// ================= ADD STATIONS =================

function addStations(){

  stationLayer.clearLayers();

  STATIONS.forEach(s => {

    const el = L.divIcon({
      className:'',
      html:`<div class="${s.type==='EV'?'marker-ev':'marker-fuel'}">${s.type==='EV'?'⚡':'⛽'}</div>`,
      iconAnchor:[17,17]
    });

    L.marker([s.lat, s.lng], { icon: el }).addTo(stationLayer)
      .bindPopup(`<b>${s.name}</b><br>${s.type}`);

  });

}


// ================= UI SETUP =================

document.addEventListener("DOMContentLoaded", () => {

  initMap();

  document.querySelectorAll('.seg-btn').forEach(btn=>{
    btn.addEventListener('click', ()=>{
      document.querySelectorAll('.seg-btn').forEach(b=>b.classList.remove('active'));
      btn.classList.add('active');
      vehicle = btn.dataset.veh;
      updateStatus('-', '');
    });
  });

  fuelLabel.textContent = `${fuelSlider.value}%`;

  fuelSlider.addEventListener('input', e=>{
    fuelLabel.textContent = `${e.target.value}%`;
  });

  $("#planBtn").addEventListener('click', planRoute);

});


// ================= HELPERS =================

const km   = m => `${(m/1000).toFixed(2)} km`;

const mins = s => `${Math.round(s/60)} min`;


// ================= TRAFFIC FACTOR =================

function tFactorByHour(){

  const h = new Date().getHours();

  if ((h>=8 && h<=10) || (h>=17 && h<=19)) return 1.25;

  if (h>=22 || h<=6) return 0.9;

  return 1.0;

}


// ================= ROUTE COLOR =================

function routeColor(tf){

  return tf > 1 ? '#ef4444' : '#2dd4bf';

}


// ================= GEOCODING =================

async function geocode(q){

  const url = NOMINATIM + encodeURIComponent(q);

  const res = await fetch(url, {
    headers: { "User-Agent":"HybridRouting/Phase1" }
  });

  const data = await res.json();

  if (!data || !data.length) throw new Error(`Location not found: ${q}`);

  return [parseFloat(data[0].lat), parseFloat(data[0].lon)];

}


// ================= STATUS =================

function updateStatus(text, cls){

  statusChip.className = `metric-chip ${cls||''} ${cls ? 'pulse':''}`;

  statusChip.innerHTML = `<span>${text}</span>`;

}


// ================= TOAST =================

function showToast(text){

  toastText.textContent = text;

  toast.classList.remove('hidden');

  toast.classList.add('show');

  setTimeout(()=> toast.classList.remove('show'), 3500);

}


// ================= CONSUMPTION =================

function computeConsumption(distanceMeters, fuelPct, vehicle){

  const kmDist = distanceMeters/1000;

  if (vehicle === 'EV'){

    const kWhPer100 = 15;

    const kwh = (kWhPer100/100)*kmDist;

    const pack = 60;

    const available = (fuelPct/100)*pack;

    return { text: `${kwh.toFixed(2)} kWh`, enough: kwh <= available };

  } else {

    const lPer100 = 7.5;

    const liters = (lPer100/100)*kmDist;

    const tank = 40;

    const available = (fuelPct/100)*tank;

    return { text: `${liters.toFixed(2)} L`, enough: liters <= available };

  }

}


// ================= FIND NEAREST STATION =================

function nearestStationTo(latlng, preferType){

  let best=null, bestD=Infinity;

  STATIONS.forEach(s=>{

    if(preferType && s.type!==preferType) return;

    const d = map.distance(latlng, L.latLng(s.lat,s.lng));

    if(d<bestD){ bestD=d; best=s; }

  });

  return best;

}


// ================= CAR ANIMATION =================

function animateCar(coords, durationMs){

  if(carMarker){ carMarker.remove(); }

  if(!coords.length) return;

  const icon=L.divIcon({html:`<div class="car">🚗</div>`,iconAnchor:[15,15]});

  carMarker=L.marker(coords[0],{icon}).addTo(map);

  let i=0;

  const steps=coords.length;

  const interval=Math.max(16,durationMs/steps);

  const timer=setInterval(()=>{

    i++;

    if(i>=steps){clearInterval(timer);return;}

    carMarker.setLatLng(coords[i]);

  },interval);

}


// ================= FETCH ROUTE =================

async function fetchRoute(A,B){

  const url=`${OSRM_SERVICE}/driving/${A[1]},${A[0]};${B[1]},${B[0]}?overview=full&geometries=geojson`;

  const r=await fetch(url);

  const j=await r.json();

  if(!j.routes||!j.routes.length) throw new Error("No route found");

  return j.routes[0];

}


// ================= PLAN ROUTE =================

async function planRoute(){

try{

const src=$("#source").value.trim()||"MG Road, Bengaluru";

const dst=$("#destination").value.trim()||"Indiranagar, Bengaluru";

const fuelPct=parseInt(fuelSlider.value,10);

updateStatus("Calculating…","");

$("#dist").textContent="—";

$("#eta").textContent="—";

$("#consumption").textContent="—";

const A=await geocode(src);

const B=await geocode(dst);

const route=await fetchRoute(A,B);

let coords = route.geometry.coordinates.map(([lng,lat])=>[lat,lng]);

routeCoords = coords;

const tf=tFactorByHour();

const adjTime=route.duration*tf;

if(routeLine) routeLine.remove();

routeLine=L.polyline(routeCoords,{
color:routeColor(tf),
weight:8,
opacity:1
}).addTo(map);

map.fitBounds(routeLine.getBounds(),{padding:[50,50]});

animateCar(routeCoords,Math.min(12000,adjTime*100));

const cons=computeConsumption(route.distance,fuelPct,vehicle);

$("#dist").textContent=km(route.distance);

$("#eta").textContent=mins(adjTime);

$("#consumption").textContent=cons.text;

if(cons.enough){

updateStatus(`${vehicle==='EV'?'⚡ Battery':'⛽ Fuel'} sufficient`,'ok');

}else{

updateStatus(`${vehicle==='EV'?'Charge':'Refuel'} needed en route`,'danger');

}

}catch(err){

console.error(err);

updateStatus(err.message||"Error","danger");

}

}