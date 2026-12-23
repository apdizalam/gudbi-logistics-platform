// ignore: unused_import
import 'package:intl/intl.dart' as intl;

import 'app_localizations.dart';

// ignore_for_file: type=lint

/// The translations for English (`en`).
class AppLocalizationsEn extends AppLocalizations {
  AppLocalizationsEn([String locale = 'en']) : super(locale);

  @override
  String get appTitle => 'GUDBI';

  @override
  String get tagline => 'Smart Deliveries. Real-Time Tracking.';

  @override
  String get languageLabel => 'Language';

  @override
  String get languageSomali => 'Soomaali';

  @override
  String get languageEnglish => 'English';

  @override
  String get welcomeLogin => 'Log in';

  @override
  String get welcomeRegister => 'Create a customer account';

  @override
  String get welcomeDriverHint =>
      'Drivers: log in with the account your company gave you.';

  @override
  String get backendTitle => 'Backend connection';

  @override
  String get backendChecking => 'Checking...';

  @override
  String backendConnected(String version) {
    return 'Connected - API v$version';
  }

  @override
  String backendReported(String status) {
    return 'API reported \"$status\"';
  }

  @override
  String get backendUnreachable => 'Backend not reachable';

  @override
  String get checkAgain => 'Check again';

  @override
  String get loginTitle => 'Log in';

  @override
  String get loginSubtitle => 'Customers and drivers use the same login.';

  @override
  String get phoneLabel => 'Phone number';

  @override
  String get passwordLabel => 'Password';

  @override
  String get loginSubmit => 'Log in';

  @override
  String get loginToRegister => 'New customer? Create an account';

  @override
  String get registerTitle => 'Create your account';

  @override
  String get registerSubtitle =>
      'Driver? Your company creates your account; use Log in.';

  @override
  String get fullNameLabel => 'Full name';

  @override
  String get registerSubmit => 'Create account';

  @override
  String get registerToLogin => 'Already have an account? Log in';

  @override
  String get changeTitle => 'Set your own password';

  @override
  String get changeSubtitle =>
      'You signed in with a temporary password from your company. Choose a new one to continue.';

  @override
  String get currentTempLabel => 'Temporary password';

  @override
  String get newPasswordLabel => 'New password';

  @override
  String get repeatPasswordLabel => 'Repeat new password';

  @override
  String get passwordsDontMatch => 'Passwords do not match';

  @override
  String get changeSubmit => 'Save and continue';

  @override
  String get logOut => 'Log out';

  @override
  String get notSupportedTitle => 'Use the GUDBI web dashboard';

  @override
  String get notSupportedBody =>
      'This app is for customers and drivers. Company and platform accounts sign in to the GUDBI web dashboard instead.';

  @override
  String get required => 'Required';

  @override
  String get passwordTooShort => 'At least 8 characters';

  @override
  String get showPassword => 'Show password';

  @override
  String get hidePassword => 'Hide password';

  @override
  String inProgress(String label) {
    return '$label, in progress';
  }

  @override
  String get errorGeneric => 'Something went wrong. Please try again.';

  @override
  String get errorNetwork =>
      'Could not reach GUDBI. Check your connection and try again.';

  @override
  String get errorInvalidCredentials =>
      'Phone number or password is incorrect.';

  @override
  String get errorPhoneInUse =>
      'This phone number already has an account. Log in instead.';

  @override
  String get errorRateLimited =>
      'Too many attempts. Wait a few minutes and try again.';

  @override
  String get errorValidation =>
      'Some details are not valid. Check them and try again.';

  @override
  String get errorCompanyInactive =>
      'Your company account is not active yet. Contact your company.';

  @override
  String get errorSessionEnded =>
      'Your session has ended. Please log in again.';

  @override
  String get errorForbidden => 'You do not have access to this.';

  @override
  String get navHome => 'Home';

  @override
  String get navDeliveries => 'Deliveries';

  @override
  String get navProfile => 'Profile';

  @override
  String get navAssignments => 'Assignments';

  @override
  String driverFor(String companies) {
    return 'Driver for $companies';
  }

  @override
  String statusLabel(String status) {
    return 'Status: $status';
  }

  @override
  String get statusPending => 'Pending';

  @override
  String get statusAssigned => 'Assigned';

  @override
  String get statusAccepted => 'Accepted';

  @override
  String get statusPickedUp => 'Picked up';

  @override
  String get statusInTransit => 'In transit';

  @override
  String get statusDelivered => 'Delivered';

  @override
  String get statusFailed => 'Failed';

  @override
  String get statusCancelled => 'Cancelled';

  @override
  String get driverAppBar => 'GUDBI Driver';

  @override
  String greeting(String name) {
    return 'Hello, $name';
  }

  @override
  String get customerHomeSubtitle =>
      'Send a parcel or follow one that is on its way.';

  @override
  String get newDelivery => 'New delivery';

  @override
  String get activeDeliveries => 'Active deliveries';

  @override
  String get allDeliveries => 'Your deliveries';

  @override
  String get deliveriesLoading => 'Loading your deliveries...';

  @override
  String get deliveriesLoadFailed => 'Could not load your deliveries.';

  @override
  String get tryAgain => 'Try again';

  @override
  String get noActiveDeliveries => 'No active deliveries';

  @override
  String get noActiveDeliveriesBody =>
      'When you send a parcel, you can follow it here.';

  @override
  String get noDeliveries => 'No deliveries yet';

  @override
  String get noDeliveriesBody =>
      'Your current and past deliveries will appear here.';

  @override
  String deliveryCardLabel(String code, String status, String from, String to) {
    return 'Delivery $code, $status, from $from to $to';
  }

  @override
  String get deliveryFrom => 'From';

  @override
  String get deliveryTo => 'To';

  @override
  String get availabilityOnline => 'You are online';

  @override
  String get availabilityOnlineBody => 'Your company can send you new jobs.';

  @override
  String get availabilityOffline => 'You are offline';

  @override
  String get availabilityOfflineBody => 'Go online to receive new jobs.';

  @override
  String get availabilitySwitch => 'Available for jobs';

  @override
  String availabilityFailed(String reason) {
    return 'Could not change your status. $reason';
  }

  @override
  String get todaysJobs => 'Today\'s jobs';

  @override
  String get jobsLoading => 'Loading your jobs...';

  @override
  String get jobsLoadFailed => 'Could not load your jobs.';

  @override
  String get noJobs => 'No jobs right now';

  @override
  String get noJobsOnlineBody => 'New jobs from your company will appear here.';

  @override
  String get noJobsOfflineBody => 'Go online to start receiving jobs.';

  @override
  String stepOf(int current, int total) {
    return 'Step $current of $total';
  }

  @override
  String get stepCompany => 'Choose a company';

  @override
  String get stepPlaces => 'Pickup and destination';

  @override
  String get stepParcel => 'Recipient and parcel';

  @override
  String get back => 'Back';

  @override
  String get continueAction => 'Continue';

  @override
  String get reviewAction => 'Review';

  @override
  String get companiesLoading => 'Loading companies...';

  @override
  String get companiesLoadFailed => 'Could not load the companies.';

  @override
  String get noCompanies => 'No company is available right now';

  @override
  String get noCompaniesBody =>
      'Companies appear here when they serve your area. Please try again later.';

  @override
  String get companyRequired => 'Choose a company to continue.';

  @override
  String get pickup => 'Pickup';

  @override
  String get destination => 'Destination';

  @override
  String get pickOnMap => 'Pick on map';

  @override
  String get savedPlaces => 'Saved places';

  @override
  String get pinOnMap => 'Pin on the map';

  @override
  String get removePin => 'Remove the pin';

  @override
  String get saveThisPlace => 'Save this place';

  @override
  String get landmarkLabel => 'Landmark or description';

  @override
  String get landmarkHint =>
      'For example: behind the central market, blue gate';

  @override
  String get landmarkTooShort => 'Describe the place in a few more words.';

  @override
  String get samePlace => 'Pickup and destination cannot be the same place.';

  @override
  String get mapPickerHint =>
      'Move the map until the pin is on the right spot, or tap the spot.';

  @override
  String get useThisSpot => 'Use this spot';

  @override
  String get savedPlacesFailed => 'Could not load your saved places.';

  @override
  String get noSavedPlaces => 'No saved places yet';

  @override
  String get noSavedPlacesBody =>
      'Pick a spot on the map, then choose Save this place.';

  @override
  String get placeLabel => 'Name of the place';

  @override
  String get placeLabelHint => 'For example: Home, Shop';

  @override
  String get save => 'Save';

  @override
  String get cancel => 'Cancel';

  @override
  String placeSaved(String label) {
    return 'Saved as $label.';
  }

  @override
  String placeSaveFailed(String reason) {
    return 'Could not save the place. $reason';
  }

  @override
  String get recipientName => 'Recipient\'s name';

  @override
  String get recipientPhone => 'Recipient\'s phone number';

  @override
  String get phoneInvalid =>
      'Enter a phone number with 7 to 15 digits, for example +252 63 4000001.';

  @override
  String get parcelDescription => 'What are you sending?';

  @override
  String get parcelHint => 'For example: documents, a small box of clothes';

  @override
  String get parcelSize => 'Parcel size';

  @override
  String get sizeSmall => 'Small';

  @override
  String get sizeSmallHint => 'Fits in a bag';

  @override
  String get sizeMedium => 'Medium';

  @override
  String get sizeMediumHint => 'A box one person can carry';

  @override
  String get sizeLarge => 'Large';

  @override
  String get sizeLargeHint => 'Needs two people or a vehicle';

  @override
  String get sizeRequired => 'Choose a parcel size.';

  @override
  String get notesLabel => 'Notes for the driver (optional)';

  @override
  String tooLong(int max) {
    return 'Too long: $max characters at most.';
  }

  @override
  String get reviewTitle => 'Check your request';

  @override
  String get reviewCompany => 'Company';

  @override
  String get reviewRecipient => 'Recipient';

  @override
  String get reviewParcel => 'Parcel';

  @override
  String get reviewNotes => 'Notes';

  @override
  String get editRequest => 'Back to edit';

  @override
  String get roleCustomer => 'Customer account';

  @override
  String get driverContactNote =>
      'To change your name or phone number, ask your company.';

  @override
  String get vehicleTitle => 'Vehicle';

  @override
  String get vehicleTypeLabel => 'Vehicle type';

  @override
  String get vehicleTypeHint => 'For example: motorbike or Probox';

  @override
  String get plateLabel => 'Plate number';

  @override
  String get plateHint => 'Leave empty if your vehicle has no plate.';

  @override
  String get plateNotSet => 'Not set';

  @override
  String get vehicleLoading => 'Loading your vehicle…';

  @override
  String get vehicleLoadFailed => 'We couldn\'t load your vehicle.';

  @override
  String get editVehicle => 'Edit vehicle';

  @override
  String get vehicleSaved => 'Vehicle details saved.';

  @override
  String tooShort(int min) {
    return 'Too short: at least $min characters.';
  }

  @override
  String get logOutConfirmTitle => 'Log out?';

  @override
  String get logOutConfirmBody =>
      'You will need your phone number and password to log in again.';

  @override
  String get navHistory => 'History';

  @override
  String get historyTitle => 'Delivery history';

  @override
  String get searchLabel => 'Search';

  @override
  String get historySearchHint => 'Tracking code, place or recipient';

  @override
  String get filterAll => 'All';

  @override
  String get noMatches => 'No deliveries match';

  @override
  String get noMatchesBody => 'Try another status or search.';

  @override
  String get clearFilters => 'Clear filters';

  @override
  String get noDriverHistory => 'No deliveries yet';

  @override
  String get noDriverHistoryBody =>
      'Deliveries assigned to you will be listed here.';

  @override
  String get historyLoadingMore => 'Loading more…';

  @override
  String get historyMoreFailed => 'Couldn\'t load more deliveries.';

  @override
  String get historyEnd => 'That\'s every delivery.';

  @override
  String get filterByStatus => 'Filter by status';

  @override
  String get deliveryDetailTitle => 'Delivery';

  @override
  String get demoRecordBanner =>
      'Demo record: sample data for the portfolio, not a real delivery.';

  @override
  String get demoBadge => 'Demo';

  @override
  String get detailLoadFailed => 'We couldn’t load this delivery.';

  @override
  String get progressTitle => 'Progress';

  @override
  String get deliveryCancelledBody => 'This delivery was cancelled.';

  @override
  String deliveryFailedBody(String reason) {
    return 'The driver could not deliver: $reason';
  }

  @override
  String get deliveredBody => 'Delivered. Thank you for using GUDBI.';

  @override
  String get driverTitle => 'Driver';

  @override
  String get noDriverYet => 'Waiting for the company to assign a driver.';

  @override
  String get customerTitle => 'Customer';

  @override
  String get routeTitle => 'Route';

  @override
  String get parcelTitle => 'Parcel';

  @override
  String get feeLabel => 'Fee';

  @override
  String get cashOnDelivery => 'Paid in cash on delivery';

  @override
  String distanceKm(String km) {
    return '$km km';
  }

  @override
  String get timelineTitle => 'Timeline';

  @override
  String timelineBy(String name) {
    return 'by $name';
  }

  @override
  String get timelineSystem => 'automatically';

  @override
  String get timelineEmpty => 'No changes yet.';

  @override
  String get cancelDelivery => 'Cancel delivery';

  @override
  String get cancelConfirmTitle => 'Cancel this delivery?';

  @override
  String get cancelConfirmBody =>
      'The company and the driver are told straight away. This cannot be undone.';

  @override
  String get keepDelivery => 'Keep it';

  @override
  String get deliveryCancelledToast => 'Delivery cancelled.';

  @override
  String get acceptJob => 'Accept job';

  @override
  String get declineJob => 'Decline';

  @override
  String get declineConfirmTitle => 'Decline this job?';

  @override
  String get declineConfirmBody =>
      'It goes back to your company to assign again.';

  @override
  String get markPickedUp => 'I have the parcel';

  @override
  String get markInTransit => 'Start the trip';

  @override
  String get markDelivered => 'Mark as delivered';

  @override
  String get markFailed => 'Could not deliver';

  @override
  String get receivedByTitle => 'Who received the parcel?';

  @override
  String get receivedByLabel => 'Name of the person (optional)';

  @override
  String get confirmDelivered => 'Confirm delivery';

  @override
  String get failReasonTitle => 'Why could it not be delivered?';

  @override
  String get failReasonLabel => 'Reason';

  @override
  String get failReasonHint => 'For example: nobody at the address';

  @override
  String get confirmFailed => 'Report failure';

  @override
  String get jobAccepted => 'Job accepted. Head to the pickup.';

  @override
  String get jobDeclined => 'Job declined.';

  @override
  String get statusSaved => 'Status updated.';

  @override
  String get errorStatusChanged =>
      'This delivery has just changed. It has been refreshed.';

  @override
  String get errorNotFound => 'This delivery could not be found.';

  @override
  String get errorOutsideArea =>
      'One of the places is outside the area GUDBI serves.';

  @override
  String get errorCompanyUnavailable =>
      'This company is not taking deliveries right now. Choose another.';

  @override
  String get quoteLoading => 'Working out the fee…';

  @override
  String get quoteFailed => 'We couldn’t work out the fee.';

  @override
  String get sendRequest => 'Send request';

  @override
  String requestSent(String code) {
    return 'Request sent. Tracking code $code.';
  }

  @override
  String get reviewPaymentNote =>
      'You pay the driver in cash when the parcel arrives. The fee comes from the company’s prices.';

  @override
  String get placePinRequired =>
      'Put a pin on the map or choose a saved place, so the fee can be worked out.';

  @override
  String get liveUpdating => 'Updates automatically';

  @override
  String get failReasonTooShort => 'Write at least 3 characters.';

  @override
  String get liveBadge => 'Live';

  @override
  String driverSeenAt(String time) {
    return 'Driver position at $time';
  }

  @override
  String get waitingForDriverPosition =>
      'Waiting for the driver’s first position';

  @override
  String get liveConnectionLost =>
      'Live connection lost. Checking for updates every 10 seconds.';

  @override
  String get driverOnMap => 'Driver';

  @override
  String get sharingOnTitle => 'Sharing your location';

  @override
  String sharingOnBody(String code) {
    return 'The customer of $code and your company can see where you are until the delivery ends or you go offline.';
  }

  @override
  String sharingLastSent(String time) {
    return 'Last sent at $time';
  }

  @override
  String get sharingPermissionTitle => 'Allow location to share your trip';

  @override
  String get sharingPermissionBody =>
      'GUDBI uses your location only while you are online with an accepted delivery, so the customer and your company can follow it. Sharing stops when the delivery ends or you go offline.';

  @override
  String get allowLocation => 'Allow location';

  @override
  String get sharingBlockedBody =>
      'Location is blocked for GUDBI. Turn it on in Settings to share your trip.';

  @override
  String get openSettings => 'Open settings';

  @override
  String get sharingServiceOffBody =>
      'Your phone\'s location is turned off. Turn it on to share your trip.';

  @override
  String get turnOnLocation => 'Turn on location';

  @override
  String get aboutGudbi => 'About GUDBI';

  @override
  String get aboutBody =>
      'GUDBI is a delivery and logistics platform: customers request deliveries from registered delivery companies, and the companies’ drivers carry them out.';

  @override
  String get onboardingSkip => 'Skip';

  @override
  String get onboardingSendTitle => 'Request a delivery';

  @override
  String get onboardingSendBody =>
      'Choose a delivery company, mark the pickup and the destination on the map, and send your request.';

  @override
  String get onboardingTrackTitle => 'Follow it on the map';

  @override
  String get onboardingTrackBody =>
      'Once a driver accepts, see where they are whenever their location is shared, with the road distance left and an estimated arrival time.';

  @override
  String get onboardingArrivalTitle => 'Know when it’s delivered';

  @override
  String get onboardingArrivalBody =>
      'When the driver confirms the handover in the app, your delivery shows as Delivered straight away.';

  @override
  String get welcomeHaveAccount => 'Already have an account?';

  @override
  String pageOf(int current, int total) {
    return 'Page $current of $total';
  }

  @override
  String get greetingNoName => 'Hello';

  @override
  String get sendParcel => 'Send a parcel';

  @override
  String get viewAll => 'View all';

  @override
  String get trackParcel => 'Track parcel';

  @override
  String get viewDetails => 'View details';

  @override
  String get nextAssigned =>
      'Assigned to a driver. Waiting for them to accept.';

  @override
  String get nextAccepted =>
      'The driver accepted and is heading to the pickup.';

  @override
  String get nextPickedUp => 'The driver has collected your parcel.';

  @override
  String get nextInTransit => 'Your parcel is on its way to the recipient.';

  @override
  String get legToPickup => 'Driver heading to the pickup';

  @override
  String get legToRecipient => 'Parcel on its way to the recipient';

  @override
  String get etaUnderMinute => 'Under a minute';

  @override
  String etaMinutes(int minutes) {
    return '$minutes min';
  }

  @override
  String etaHoursMinutes(int hours, int minutes) {
    return '$hours h $minutes min';
  }

  @override
  String remainingKm(String km) {
    return '$km km left by road';
  }

  @override
  String remainingM(int metres) {
    return '$metres m left by road';
  }

  @override
  String arrivesAround(String time) {
    return 'Estimated arrival $time';
  }

  @override
  String get estimateNote =>
      'Estimated from the road distance and typical speeds. Traffic and stops can change it.';

  @override
  String legProgress(int percent) {
    return '$percent% of this leg driven';
  }

  @override
  String get updatedJustNow => 'Driver position updated just now';

  @override
  String updatedSecondsAgo(int seconds) {
    return 'Driver position updated $seconds s ago';
  }

  @override
  String updatedMinutesAgo(int minutes) {
    return 'Driver position updated $minutes min ago';
  }

  @override
  String get staleTitle => 'No recent update from the driver';

  @override
  String staleBody(String time) {
    return 'Last known position at $time. The estimate returns when a new position arrives.';
  }

  @override
  String get routingUnavailable =>
      'An arrival estimate is not available right now. The driver’s position is still shown.';

  @override
  String get noRoadRoute =>
      'No road route was found from the driver’s position, so there is no estimate.';

  @override
  String get rerouted => 'The driver took a different road. Route updated.';

  @override
  String get estimateRefreshFailed =>
      'Could not refresh the estimate. Showing the last one.';

  @override
  String get cameraFollow => 'Follow the driver';

  @override
  String get cameraOverview => 'Show the whole route';

  @override
  String get parcelDelivered => 'Parcel delivered';

  @override
  String deliveredTo(String place) {
    return 'Delivered to $place';
  }

  @override
  String get vehicleMotorcycle => 'Motorcycle';

  @override
  String get vehicleBicycle => 'Bicycle';

  @override
  String get vehicleCar => 'Car';

  @override
  String get vehicleVan => 'Van';

  @override
  String get vehicleTruck => 'Truck';

  @override
  String get vehicleOther => 'Vehicle';

  @override
  String get mapLoading => 'Loading map…';

  @override
  String get mapTilesFailed =>
      'The map could not load. Check the internet connection.';

  @override
  String get mapTilesPartial => 'Part of the map did not load';

  @override
  String get mapZoomIn => 'Zoom in';

  @override
  String get mapZoomOut => 'Zoom out';

  @override
  String get mapFullScreen => 'Full-screen map';

  @override
  String get mapCloseFullScreen => 'Close the full-screen map';

  @override
  String get cameraFollowMe => 'Follow my position';

  @override
  String get callAction => 'Call';

  @override
  String get messageAction => 'Message';

  @override
  String get contactFailed => 'This phone cannot open calls or messages.';

  @override
  String get sheetHandle => 'Drag up for details';

  @override
  String get stepReassigned => 'Assigned again to a driver';

  @override
  String get stepNotReached => 'Not reached';

  @override
  String get noTurnGuidance =>
      'Follow the highlighted road. Turn-by-turn directions are not available yet.';

  @override
  String get timelineAllEvents => 'Full history';
}
