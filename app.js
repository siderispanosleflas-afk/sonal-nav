let map;
let userPos = [23.7275, 37.9838];
let destination = null;

let routeSteps = [];
let stepIndex = 0;

let userMarker;
let followUser = true;
let is3D = true;

let currentHeading = 0;

let destinationName = "";

/* ---------------- NAV MODE ---------------- */
let followLocked = false;
let followInterval = null;

/* ---------------- MAP ---------------- */
function initMap() {
  map = new maplibregl.Map({
    container: "map",
    style: "https://tiles.openfreemap.org/styles/liberty",
    center: userPos,
    zoom: 16,
    pitch: 60,
    bearing: 0
  });

  map.on("load", applyView);

  userMarker = new maplibregl.Marker({
    element: createArrow()
  })
    .setLngLat(userPos)
    .addTo(map);

  trackGPS();

  /* ---------------- PIN BUTTON ---------------- */
  const pinBtn = document.getElementById("pinBtn");

  let holdTimer = null;
  let held = false;

  pinBtn.addEventListener("pointerdown", () => {
    held = false;

    holdTimer = setTimeout(() => {
      held = true;

      // TOGGLE NAV MODE
      followLocked = !followLocked;

      if (followLocked) {
        startFollowLock();
        showNotification("Navigation mode ON");
      } else {
        stopFollowLock();
        showNotification("Navigation mode OFF");
      }

    }, 3000);
  });

  pinBtn.addEventListener("pointerup", () => {
    clearTimeout(holdTimer);

    // short tap = center only
    if (!held) {
      centerUser();
    }
  });

  pinBtn.addEventListener("pointerleave", () => {
    clearTimeout(holdTimer);
  });
}

/* ---------------- NOTIFICATION ---------------- */
function showNotification(text) {
  const el = document.createElement("div");

  el.textContent = text;
  el.style.position = "absolute";
  el.style.top = "80px";
  el.style.left = "50%";
  el.style.transform = "translateX(-50%)";
  el.style.background = "rgba(0,0,0,0.85)";
  el.style.color = "white";
  el.style.padding = "10px 16px";
  el.style.borderRadius = "12px";
  el.style.zIndex = "9999";
  el.style.fontSize = "14px";

  document.body.appendChild(el);

  setTimeout(() => el.remove(), 2000);
}

/* ---------------- ARROW ---------------- */
function createArrow() {
  const wrapper = document.createElement("div");
  wrapper.className = "arrow-wrapper";

  const arrow = document.createElement("div");
  arrow.className = "arrow";

  wrapper.appendChild(arrow);
  return wrapper;
}

/* ---------------- GPS ---------------- */
function trackGPS() {
  navigator.geolocation.watchPosition(
    pos => {
      const lng = pos.coords.longitude;
      const lat = pos.coords.latitude;

      userPos = [lng, lat];
      userMarker.setLngLat(userPos);

      /* SPEED */
      const speed = pos.coords.speed || 0;
      document.getElementById("speedValue").textContent =
        Math.round(speed * 3.6);

      /* ROUTE DIRECTION */
      let heading = currentHeading;

      if (routeSteps.length > 0) {
        const nextStep = routeSteps[stepIndex];

        if (nextStep && nextStep.maneuver) {
          heading = getBearing(userPos, nextStep.maneuver.location);
        } else if (destination) {
          heading = getBearing(userPos, destination);
        }
      }

      currentHeading = heading;

      const el = userMarker.getElement();
      const wrapper = el.querySelector(".arrow-wrapper");
      wrapper.style.transform = `rotate(${heading}deg)`;

      /* CAMERA CONTROL */
      if (followUser || followLocked) {
        map.easeTo({
          center: userPos,
          duration: 200,
          pitch: is3D ? 60 : 0,
          bearing: is3D ? heading : 0
        });
      }

      updateLiveNav(pos);
    },
    err => console.log(err),
    {
      enableHighAccuracy: true,
      maximumAge: 0
    }
  );
}

/* ---------------- SEARCH ---------------- */
async function searchDestination() {
  const q = document.getElementById("searchBox").value;

  const res = await fetch(
    `https://nominatim.openstreetmap.org/search?format=json&q=${q}`
  );

  const data = await res.json();
  if (!data.length) return alert("Not found");

  destinationName = data[0].display_name.split(",")[0];

  destination = [
    parseFloat(data[0].lon),
    parseFloat(data[0].lat)
  ];

  buildRoute();
}

/* ---------------- ROUTE ---------------- */
async function buildRoute() {
  const url =
    `https://router.project-osrm.org/route/v1/driving/` +
    `${userPos[0]},${userPos[1]};${destination[0]},${destination[1]}?steps=true&geometries=geojson`;

  const res = await fetch(url);
  const data = await res.json();

  const route = data.routes[0];

  routeSteps = route.legs[0].steps;
  stepIndex = 0;

  drawRoute(route.geometry);
}

/* ---------------- DRAW ---------------- */
function drawRoute(geometry) {
  if (map.getSource("route")) {
    map.removeLayer("routeLine");
    map.removeSource("route");
  }

  map.addSource("route", {
    type: "geojson",
    data: {
      type: "Feature",
      geometry
    }
  });

  map.addLayer({
    id: "routeLine",
    type: "line",
    source: "route",
    paint: {
      "line-color": "#00ff88",
      "line-width": 5
    }
  });

  const bounds = new maplibregl.LngLatBounds();
  geometry.coordinates.forEach(c => bounds.extend(c));
  map.fitBounds(bounds, { padding: 50 });
}

/* ---------------- LIVE NAV ---------------- */
function updateLiveNav(pos) {
  if (!destination) return;

  const dist = getDistance(userPos, destination);

  const km =
    dist < 1000
      ? `${Math.round(dist)} m`
      : `${(dist / 1000).toFixed(1)} km`;

  const speed = pos.coords.speed || 1;
  const etaMin = Math.round((dist / speed) / 60);

  const eta =
    etaMin < 60 ? `${etaMin} min` : `${Math.floor(etaMin / 60)}h`;

  document.getElementById("steps").innerHTML =
    `📍 ${destinationName} • ${km} • ETA ${eta}`;
}

/* ---------------- BEARING ---------------- */
function getBearing(a, b) {
  const lat1 = a[1] * Math.PI / 180;
  const lon1 = a[0] * Math.PI / 180;
  const lat2 = b[1] * Math.PI / 180;
  const lon2 = b[0] * Math.PI / 180;

  const dLon = lon2 - lon1;

  const y = Math.sin(dLon) * Math.cos(lat2);
  const x =
    Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);

  return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
}

/* ---------------- NAV MODE CONTROL ---------------- */
function startFollowLock() {
  followLocked = true;

  followInterval = setInterval(() => {
    map.easeTo({
      center: userPos,
      duration: 150,
      pitch: is3D ? 60 : 0,
      bearing: is3D ? currentHeading : 0
    });
  }, 200);
}

function stopFollowLock() {
  followLocked = false;

  if (followInterval) {
    clearInterval(followInterval);
    followInterval = null;
  }
}

/* ---------------- CONTROLS ---------------- */
function centerUser() {
  followUser = true;

  map.easeTo({
    center: userPos,
    duration: 200,
    pitch: is3D ? 60 : 0,
    bearing: is3D ? currentHeading : 0
  });
}

function toggleFollow() {
  followUser = !followUser;
}

function resetNorth() {
  map.rotateTo(0);
  map.setPitch(is3D ? 60 : 0);
}

function toggleView() {
  is3D = !is3D;
  applyView();
}

function applyView() {
  if (!map) return;
  map.setPitch(is3D ? 60 : 0);
}

/* ---------------- START ---------------- */
initMap();