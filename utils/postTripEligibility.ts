// Spec bms/0085: the post-trip inspection is offered to the Driver after the post-service form is
// submitted. The server decides eligibility (a recorded trip start, the same Driver, one per trip),
// so this only controls whether the entry point is shown.
export function canOfferPostTripInspection(jobOrder: { postServiceFormSubmitted: boolean }, isDriver: boolean): boolean {
  return isDriver && jobOrder.postServiceFormSubmitted === true;
}
