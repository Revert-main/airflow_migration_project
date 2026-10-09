(function () {
  var car = document.getElementById('saraCar');
  if (!car) return;
  if (!car.hasAttribute('tabindex')) car.setAttribute('tabindex', '0');
  car.setAttribute('role', 'group');
  car.setAttribute('aria-label', 'announcements');
})();
