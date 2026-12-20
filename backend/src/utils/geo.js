// Great-circle distance between two lat/lng points, in kilometres (haversine formula).
const toRad = (deg) => (deg * Math.PI) / 180;

function distanceKm(lat1, lng1, lat2, lng2) {
  const R = 6371; // Earth radius in km
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

const isCoord = (n) => n !== undefined && n !== null && n !== '' && Number.isFinite(Number(n));

module.exports = { distanceKm, isCoord };
