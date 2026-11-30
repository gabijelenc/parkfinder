(function () {
  'use strict';
  document.addEventListener('click', function (event) {
    if (event.target.closest('.lang-btn,[data-prof-lang],#themeToggleBtn,#profileThemeBtn')) {
      window.ParkFinderApp.state.preferencesChosenThisPage = true;
    }
  }, true);
  var select = document.getElementById('profileVehicleSel');
  var label = document.getElementById('profileVehicleLabel');
  function syncVehicles() {
    var app = window.ParkFinderApp;
    var state = app.state;
    var vehicles = state.vehicles || [];
    select.replaceChildren();
    label.textContent = state.lang === 'en' ? 'Vehicle from profile' : 'Vehículo del perfil';
    select.hidden = !state.user || !vehicles.length;
    label.hidden = select.hidden;
    select.closest('.sf-vehicle').classList.toggle('has-profile', !select.hidden);
    if (select.hidden) return;
    if (vehicles.length > 1 && !state.selectedVehicleId) {
      select.add(new Option(state.lang === 'en' ? 'Choose your vehicle' : 'Elegí tu vehículo', ''));
    }
    vehicles.forEach(function (vehicle) {
      select.add(new Option(vehicle.plate + ' · ' + vehicle.vehicle_type, vehicle.id));
    });
    select.value = state.selectedVehicleId || '';
  }
  select.addEventListener('change', function () {
    var state = window.ParkFinderApp.state;
    var vehicle = (state.vehicles || []).find(function (v) { return v.id === select.value; });
    if (!vehicle) return;
    state.selectedVehicleId = vehicle.id;
    state.vehicleChoiceExplicit = true;
    var type = document.getElementById('vehicleSel');
    type.value = vehicle.vehicle_type;
    type.dispatchEvent(new Event('change', { bubbles:true }));
    document.getElementById('searchBtn').click();
  });
  window.ParkFinderUrban = { syncVehicles:syncVehicles };
  document.querySelectorAll('.lang-btn').forEach(function (button) {
    button.addEventListener('click', syncVehicles);
  });
  var toggle=document.getElementById('mobileViewToggle');
  document.querySelector('.filter-selects').prepend(toggle);
  syncVehicles();
})();
