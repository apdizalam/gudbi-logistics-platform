import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/widgets.dart';
import 'package:material_ui/material_ui.dart' show GlobalMaterialLocalizations;
import 'package:intl/intl.dart' as intl;

import 'app_localizations_en.dart';
import 'app_localizations_so.dart';

// ignore_for_file: type=lint

/// Callers can lookup localized strings with an instance of AppLocalizations
/// returned by `AppLocalizations.of(context)`.
///
/// Applications need to include `AppLocalizations.delegate()` in their app's
/// `localizationDelegates` list, and the locales they support in the app's
/// `supportedLocales` list. For example:
///
/// ```dart
/// import 'l10n/app_localizations.dart';
///
/// return MaterialApp(
///   localizationsDelegates: AppLocalizations.localizationsDelegates,
///   supportedLocales: AppLocalizations.supportedLocales,
///   home: MyApplicationHome(),
/// );
/// ```
///
/// ## Update pubspec.yaml
///
/// Please make sure to update your pubspec.yaml to include the following
/// packages:
///
/// ```yaml
/// dependencies:
///   # Internationalization support.
///   flutter_localizations:
///     sdk: flutter
///   intl: any # Use the pinned version from flutter_localizations
///
///   # Rest of dependencies
/// ```
///
/// ## iOS Applications
///
/// iOS applications define key application metadata, including supported
/// locales, in an Info.plist file that is built into the application bundle.
/// To configure the locales supported by your app, you’ll need to edit this
/// file.
///
/// First, open your project’s ios/Runner.xcworkspace Xcode workspace file.
/// Then, in the Project Navigator, open the Info.plist file under the Runner
/// project’s Runner folder.
///
/// Next, select the Information Property List item, select Add Item from the
/// Editor menu, then select Localizations from the pop-up menu.
///
/// Select and expand the newly-created Localizations item then, for each
/// locale your application supports, add a new item and select the locale
/// you wish to add from the pop-up menu in the Value field. This list should
/// be consistent with the languages listed in the AppLocalizations.supportedLocales
/// property.
abstract class AppLocalizations {
  AppLocalizations(String locale)
    : localeName = intl.Intl.canonicalizedLocale(locale.toString());

  final String localeName;

  static AppLocalizations of(BuildContext context) {
    return Localizations.of<AppLocalizations>(context, AppLocalizations)!;
  }

  static const LocalizationsDelegate<AppLocalizations> delegate =
      _AppLocalizationsDelegate();

  /// A list of this localizations delegate along with the default localizations
  /// delegates.
  ///
  /// Returns a list of localizations delegates containing this delegate along with
  /// GlobalMaterialLocalizations.delegates.
  ///
  /// Additional delegates can be added by appending to this list in
  /// MaterialApp. This list does not have to be used at all if a custom list
  /// of delegates is preferred or required.
  static const List<LocalizationsDelegate<dynamic>> localizationsDelegates =
      <LocalizationsDelegate<dynamic>>[
        delegate,
        ...GlobalMaterialLocalizations.delegates,
      ];

  /// A list of this localizations delegate's supported locales.
  static const List<Locale> supportedLocales = <Locale>[
    Locale('en'),
    Locale('so'),
  ];

  /// Brand name, not translated
  ///
  /// In en, this message translates to:
  /// **'GUDBI'**
  String get appTitle;

  /// Brand tagline
  ///
  /// In en, this message translates to:
  /// **'Smart Deliveries. Real-Time Tracking.'**
  String get tagline;

  /// Label of the language switch
  ///
  /// In en, this message translates to:
  /// **'Language'**
  String get languageLabel;

  /// Somali, written in Somali in both languages
  ///
  /// In en, this message translates to:
  /// **'Soomaali'**
  String get languageSomali;

  /// English, written in English in both languages
  ///
  /// In en, this message translates to:
  /// **'English'**
  String get languageEnglish;

  /// Welcome: main button
  ///
  /// In en, this message translates to:
  /// **'Log in'**
  String get welcomeLogin;

  /// Welcome: second button
  ///
  /// In en, this message translates to:
  /// **'Create a customer account'**
  String get welcomeRegister;

  /// Welcome: hint for drivers
  ///
  /// In en, this message translates to:
  /// **'Drivers: log in with the account your company gave you.'**
  String get welcomeDriverHint;

  /// Welcome: connection card title
  ///
  /// In en, this message translates to:
  /// **'Backend connection'**
  String get backendTitle;

  /// Connection check running
  ///
  /// In en, this message translates to:
  /// **'Checking...'**
  String get backendChecking;

  /// Connection OK
  ///
  /// In en, this message translates to:
  /// **'Connected - API v{version}'**
  String backendConnected(String version);

  /// API answered with a non-ok status
  ///
  /// In en, this message translates to:
  /// **'API reported \"{status}\"'**
  String backendReported(String status);

  /// Connection failed
  ///
  /// In en, this message translates to:
  /// **'Backend not reachable'**
  String get backendUnreachable;

  /// Retry the connection check
  ///
  /// In en, this message translates to:
  /// **'Check again'**
  String get checkAgain;

  /// Login screen title
  ///
  /// In en, this message translates to:
  /// **'Log in'**
  String get loginTitle;

  /// Login screen subtitle
  ///
  /// In en, this message translates to:
  /// **'Customers and drivers use the same login.'**
  String get loginSubtitle;

  /// Phone field
  ///
  /// In en, this message translates to:
  /// **'Phone number'**
  String get phoneLabel;

  /// Password field
  ///
  /// In en, this message translates to:
  /// **'Password'**
  String get passwordLabel;

  /// Login button
  ///
  /// In en, this message translates to:
  /// **'Log in'**
  String get loginSubmit;

  /// Link to registration
  ///
  /// In en, this message translates to:
  /// **'New customer? Create an account'**
  String get loginToRegister;

  /// Register screen title
  ///
  /// In en, this message translates to:
  /// **'Create your account'**
  String get registerTitle;

  /// Register screen subtitle
  ///
  /// In en, this message translates to:
  /// **'Driver? Your company creates your account; use Log in.'**
  String get registerSubtitle;

  /// Full name field
  ///
  /// In en, this message translates to:
  /// **'Full name'**
  String get fullNameLabel;

  /// Register button
  ///
  /// In en, this message translates to:
  /// **'Create account'**
  String get registerSubmit;

  /// Link to login
  ///
  /// In en, this message translates to:
  /// **'Already have an account? Log in'**
  String get registerToLogin;

  /// Change-password screen title
  ///
  /// In en, this message translates to:
  /// **'Set your own password'**
  String get changeTitle;

  /// Change-password screen subtitle
  ///
  /// In en, this message translates to:
  /// **'You signed in with a temporary password from your company. Choose a new one to continue.'**
  String get changeSubtitle;

  /// Current (temporary) password field
  ///
  /// In en, this message translates to:
  /// **'Temporary password'**
  String get currentTempLabel;

  /// New password field
  ///
  /// In en, this message translates to:
  /// **'New password'**
  String get newPasswordLabel;

  /// Repeat password field
  ///
  /// In en, this message translates to:
  /// **'Repeat new password'**
  String get repeatPasswordLabel;

  /// Validation: the two new passwords differ
  ///
  /// In en, this message translates to:
  /// **'Passwords do not match'**
  String get passwordsDontMatch;

  /// Change-password button
  ///
  /// In en, this message translates to:
  /// **'Save and continue'**
  String get changeSubmit;

  /// Log-out button
  ///
  /// In en, this message translates to:
  /// **'Log out'**
  String get logOut;

  /// Title for company and platform accounts
  ///
  /// In en, this message translates to:
  /// **'Use the GUDBI web dashboard'**
  String get notSupportedTitle;

  /// Explanation for company and platform accounts
  ///
  /// In en, this message translates to:
  /// **'This app is for customers and drivers. Company and platform accounts sign in to the GUDBI web dashboard instead.'**
  String get notSupportedBody;

  /// Validation: empty field
  ///
  /// In en, this message translates to:
  /// **'Required'**
  String get required;

  /// Validation: password length
  ///
  /// In en, this message translates to:
  /// **'At least 8 characters'**
  String get passwordTooShort;

  /// Tooltip of the eye button
  ///
  /// In en, this message translates to:
  /// **'Show password'**
  String get showPassword;

  /// Tooltip of the eye button
  ///
  /// In en, this message translates to:
  /// **'Hide password'**
  String get hidePassword;

  /// Screen-reader label of a busy button
  ///
  /// In en, this message translates to:
  /// **'{label}, in progress'**
  String inProgress(String label);

  /// Unknown error
  ///
  /// In en, this message translates to:
  /// **'Something went wrong. Please try again.'**
  String get errorGeneric;

  /// No connection
  ///
  /// In en, this message translates to:
  /// **'Could not reach GUDBI. Check your connection and try again.'**
  String get errorNetwork;

  /// Wrong login
  ///
  /// In en, this message translates to:
  /// **'Phone number or password is incorrect.'**
  String get errorInvalidCredentials;

  /// Registration with a used phone number
  ///
  /// In en, this message translates to:
  /// **'This phone number already has an account. Log in instead.'**
  String get errorPhoneInUse;

  /// Rate limited
  ///
  /// In en, this message translates to:
  /// **'Too many attempts. Wait a few minutes and try again.'**
  String get errorRateLimited;

  /// Server rejected the input
  ///
  /// In en, this message translates to:
  /// **'Some details are not valid. Check them and try again.'**
  String get errorValidation;

  /// Company pending or suspended
  ///
  /// In en, this message translates to:
  /// **'Your company account is not active yet. Contact your company.'**
  String get errorCompanyInactive;

  /// Session expired or revoked
  ///
  /// In en, this message translates to:
  /// **'Your session has ended. Please log in again.'**
  String get errorSessionEnded;

  /// Forbidden
  ///
  /// In en, this message translates to:
  /// **'You do not have access to this.'**
  String get errorForbidden;

  /// Customer tab
  ///
  /// In en, this message translates to:
  /// **'Home'**
  String get navHome;

  /// Customer tab
  ///
  /// In en, this message translates to:
  /// **'Deliveries'**
  String get navDeliveries;

  /// Profile tab
  ///
  /// In en, this message translates to:
  /// **'Profile'**
  String get navProfile;

  /// Driver tab
  ///
  /// In en, this message translates to:
  /// **'Assignments'**
  String get navAssignments;

  /// Company (or companies) the driver works for
  ///
  /// In en, this message translates to:
  /// **'Driver for {companies}'**
  String driverFor(String companies);

  /// Screen-reader label of a status pill
  ///
  /// In en, this message translates to:
  /// **'Status: {status}'**
  String statusLabel(String status);

  /// Delivery status
  ///
  /// In en, this message translates to:
  /// **'Pending'**
  String get statusPending;

  /// Delivery status
  ///
  /// In en, this message translates to:
  /// **'Assigned'**
  String get statusAssigned;

  /// Delivery status
  ///
  /// In en, this message translates to:
  /// **'Accepted'**
  String get statusAccepted;

  /// Delivery status
  ///
  /// In en, this message translates to:
  /// **'Picked up'**
  String get statusPickedUp;

  /// Delivery status
  ///
  /// In en, this message translates to:
  /// **'In transit'**
  String get statusInTransit;

  /// Delivery status
  ///
  /// In en, this message translates to:
  /// **'Delivered'**
  String get statusDelivered;

  /// Delivery status
  ///
  /// In en, this message translates to:
  /// **'Failed'**
  String get statusFailed;

  /// Delivery status
  ///
  /// In en, this message translates to:
  /// **'Cancelled'**
  String get statusCancelled;

  /// App bar title of the driver shell
  ///
  /// In en, this message translates to:
  /// **'GUDBI Driver'**
  String get driverAppBar;

  /// Greeting at the top of the customer and driver home screens
  ///
  /// In en, this message translates to:
  /// **'Hello, {name}'**
  String greeting(String name);

  /// Home screen line under the greeting
  ///
  /// In en, this message translates to:
  /// **'Send a parcel or follow one that is on its way.'**
  String get customerHomeSubtitle;

  /// Button that starts creating a delivery
  ///
  /// In en, this message translates to:
  /// **'New delivery'**
  String get newDelivery;

  /// Home screen section heading
  ///
  /// In en, this message translates to:
  /// **'Active deliveries'**
  String get activeDeliveries;

  /// Deliveries tab heading
  ///
  /// In en, this message translates to:
  /// **'Your deliveries'**
  String get allDeliveries;

  /// Loading state of a delivery list
  ///
  /// In en, this message translates to:
  /// **'Loading your deliveries...'**
  String get deliveriesLoading;

  /// Error state of a delivery list
  ///
  /// In en, this message translates to:
  /// **'Could not load your deliveries.'**
  String get deliveriesLoadFailed;

  /// Retry button
  ///
  /// In en, this message translates to:
  /// **'Try again'**
  String get tryAgain;

  /// Empty state title on the home screen
  ///
  /// In en, this message translates to:
  /// **'No active deliveries'**
  String get noActiveDeliveries;

  /// Empty state text on the home screen
  ///
  /// In en, this message translates to:
  /// **'When you send a parcel, you can follow it here.'**
  String get noActiveDeliveriesBody;

  /// Empty state title on the Deliveries tab
  ///
  /// In en, this message translates to:
  /// **'No deliveries yet'**
  String get noDeliveries;

  /// Empty state text on the Deliveries tab
  ///
  /// In en, this message translates to:
  /// **'Your current and past deliveries will appear here.'**
  String get noDeliveriesBody;

  /// Screen reader label of a delivery card
  ///
  /// In en, this message translates to:
  /// **'Delivery {code}, {status}, from {from} to {to}'**
  String deliveryCardLabel(String code, String status, String from, String to);

  /// Label before the pickup place
  ///
  /// In en, this message translates to:
  /// **'From'**
  String get deliveryFrom;

  /// Label before the destination
  ///
  /// In en, this message translates to:
  /// **'To'**
  String get deliveryTo;

  /// Driver status title when online
  ///
  /// In en, this message translates to:
  /// **'You are online'**
  String get availabilityOnline;

  /// Driver status text when online
  ///
  /// In en, this message translates to:
  /// **'Your company can send you new jobs.'**
  String get availabilityOnlineBody;

  /// Driver status title when offline
  ///
  /// In en, this message translates to:
  /// **'You are offline'**
  String get availabilityOffline;

  /// Driver status text when offline
  ///
  /// In en, this message translates to:
  /// **'Go online to receive new jobs.'**
  String get availabilityOfflineBody;

  /// Screen reader label of the online/offline switch
  ///
  /// In en, this message translates to:
  /// **'Available for jobs'**
  String get availabilitySwitch;

  /// Shown when going online or offline fails
  ///
  /// In en, this message translates to:
  /// **'Could not change your status. {reason}'**
  String availabilityFailed(String reason);

  /// Driver home section heading
  ///
  /// In en, this message translates to:
  /// **'Today\'s jobs'**
  String get todaysJobs;

  /// Loading state of the job list
  ///
  /// In en, this message translates to:
  /// **'Loading your jobs...'**
  String get jobsLoading;

  /// Error state of the job list
  ///
  /// In en, this message translates to:
  /// **'Could not load your jobs.'**
  String get jobsLoadFailed;

  /// Empty job list title
  ///
  /// In en, this message translates to:
  /// **'No jobs right now'**
  String get noJobs;

  /// Empty job list text while online
  ///
  /// In en, this message translates to:
  /// **'New jobs from your company will appear here.'**
  String get noJobsOnlineBody;

  /// Empty job list text while offline
  ///
  /// In en, this message translates to:
  /// **'Go online to start receiving jobs.'**
  String get noJobsOfflineBody;

  /// Progress above each step of the delivery form
  ///
  /// In en, this message translates to:
  /// **'Step {current} of {total}'**
  String stepOf(int current, int total);

  /// Title of step 1
  ///
  /// In en, this message translates to:
  /// **'Choose a company'**
  String get stepCompany;

  /// Title of step 2
  ///
  /// In en, this message translates to:
  /// **'Pickup and destination'**
  String get stepPlaces;

  /// Title of step 3
  ///
  /// In en, this message translates to:
  /// **'Recipient and parcel'**
  String get stepParcel;

  /// Button: previous step
  ///
  /// In en, this message translates to:
  /// **'Back'**
  String get back;

  /// Button: next step
  ///
  /// In en, this message translates to:
  /// **'Continue'**
  String get continueAction;

  /// Button on the last step: open the review
  ///
  /// In en, this message translates to:
  /// **'Review'**
  String get reviewAction;

  /// Loading state of the company list
  ///
  /// In en, this message translates to:
  /// **'Loading companies...'**
  String get companiesLoading;

  /// Error state of the company list
  ///
  /// In en, this message translates to:
  /// **'Could not load the companies.'**
  String get companiesLoadFailed;

  /// Empty company list title
  ///
  /// In en, this message translates to:
  /// **'No company is available right now'**
  String get noCompanies;

  /// Empty company list text
  ///
  /// In en, this message translates to:
  /// **'Companies appear here when they serve your area. Please try again later.'**
  String get noCompaniesBody;

  /// Validation: no company chosen
  ///
  /// In en, this message translates to:
  /// **'Choose a company to continue.'**
  String get companyRequired;

  /// Where the parcel is collected
  ///
  /// In en, this message translates to:
  /// **'Pickup'**
  String get pickup;

  /// Where the parcel goes
  ///
  /// In en, this message translates to:
  /// **'Destination'**
  String get destination;

  /// Button: open the map picker
  ///
  /// In en, this message translates to:
  /// **'Pick on map'**
  String get pickOnMap;

  /// Button and sheet title: saved places
  ///
  /// In en, this message translates to:
  /// **'Saved places'**
  String get savedPlaces;

  /// A place chosen on the map (not a saved place)
  ///
  /// In en, this message translates to:
  /// **'Pin on the map'**
  String get pinOnMap;

  /// Tooltip: remove the chosen map pin
  ///
  /// In en, this message translates to:
  /// **'Remove the pin'**
  String get removePin;

  /// Button and dialog title: save the pin as a saved place
  ///
  /// In en, this message translates to:
  /// **'Save this place'**
  String get saveThisPlace;

  /// Field: describe the place in words
  ///
  /// In en, this message translates to:
  /// **'Landmark or description'**
  String get landmarkLabel;

  /// Example inside the landmark field
  ///
  /// In en, this message translates to:
  /// **'For example: behind the central market, blue gate'**
  String get landmarkHint;

  /// Validation: description too short
  ///
  /// In en, this message translates to:
  /// **'Describe the place in a few more words.'**
  String get landmarkTooShort;

  /// Validation: same pin twice
  ///
  /// In en, this message translates to:
  /// **'Pickup and destination cannot be the same place.'**
  String get samePlace;

  /// Instructions above the map picker
  ///
  /// In en, this message translates to:
  /// **'Move the map until the pin is on the right spot, or tap the spot.'**
  String get mapPickerHint;

  /// Button: confirm the map pin
  ///
  /// In en, this message translates to:
  /// **'Use this spot'**
  String get useThisSpot;

  /// Error state of the saved places sheet
  ///
  /// In en, this message translates to:
  /// **'Could not load your saved places.'**
  String get savedPlacesFailed;

  /// Empty saved places title
  ///
  /// In en, this message translates to:
  /// **'No saved places yet'**
  String get noSavedPlaces;

  /// Empty saved places text
  ///
  /// In en, this message translates to:
  /// **'Pick a spot on the map, then choose Save this place.'**
  String get noSavedPlacesBody;

  /// Field: saved place name
  ///
  /// In en, this message translates to:
  /// **'Name of the place'**
  String get placeLabel;

  /// Example inside the place name field
  ///
  /// In en, this message translates to:
  /// **'For example: Home, Shop'**
  String get placeLabelHint;

  /// Button
  ///
  /// In en, this message translates to:
  /// **'Save'**
  String get save;

  /// Button
  ///
  /// In en, this message translates to:
  /// **'Cancel'**
  String get cancel;

  /// Shown after saving a place
  ///
  /// In en, this message translates to:
  /// **'Saved as {label}.'**
  String placeSaved(String label);

  /// Shown when saving a place fails
  ///
  /// In en, this message translates to:
  /// **'Could not save the place. {reason}'**
  String placeSaveFailed(String reason);

  /// Field
  ///
  /// In en, this message translates to:
  /// **'Recipient\'s name'**
  String get recipientName;

  /// Field
  ///
  /// In en, this message translates to:
  /// **'Recipient\'s phone number'**
  String get recipientPhone;

  /// Validation: bad phone number
  ///
  /// In en, this message translates to:
  /// **'Enter a phone number with 7 to 15 digits, for example +252 63 4000001.'**
  String get phoneInvalid;

  /// Field: parcel description
  ///
  /// In en, this message translates to:
  /// **'What are you sending?'**
  String get parcelDescription;

  /// Example inside the parcel field
  ///
  /// In en, this message translates to:
  /// **'For example: documents, a small box of clothes'**
  String get parcelHint;

  /// Heading of the size choice
  ///
  /// In en, this message translates to:
  /// **'Parcel size'**
  String get parcelSize;

  /// Parcel size
  ///
  /// In en, this message translates to:
  /// **'Small'**
  String get sizeSmall;

  /// What small means
  ///
  /// In en, this message translates to:
  /// **'Fits in a bag'**
  String get sizeSmallHint;

  /// Parcel size
  ///
  /// In en, this message translates to:
  /// **'Medium'**
  String get sizeMedium;

  /// What medium means
  ///
  /// In en, this message translates to:
  /// **'A box one person can carry'**
  String get sizeMediumHint;

  /// Parcel size
  ///
  /// In en, this message translates to:
  /// **'Large'**
  String get sizeLarge;

  /// What large means
  ///
  /// In en, this message translates to:
  /// **'Needs two people or a vehicle'**
  String get sizeLargeHint;

  /// Validation: no size chosen
  ///
  /// In en, this message translates to:
  /// **'Choose a parcel size.'**
  String get sizeRequired;

  /// Field
  ///
  /// In en, this message translates to:
  /// **'Notes for the driver (optional)'**
  String get notesLabel;

  /// Validation: text too long
  ///
  /// In en, this message translates to:
  /// **'Too long: {max} characters at most.'**
  String tooLong(int max);

  /// Review screen title
  ///
  /// In en, this message translates to:
  /// **'Check your request'**
  String get reviewTitle;

  /// Review row label
  ///
  /// In en, this message translates to:
  /// **'Company'**
  String get reviewCompany;

  /// Review row label
  ///
  /// In en, this message translates to:
  /// **'Recipient'**
  String get reviewRecipient;

  /// Review row label
  ///
  /// In en, this message translates to:
  /// **'Parcel'**
  String get reviewParcel;

  /// Review row label
  ///
  /// In en, this message translates to:
  /// **'Notes'**
  String get reviewNotes;

  /// Button on the review screen
  ///
  /// In en, this message translates to:
  /// **'Back to edit'**
  String get editRequest;

  /// Profile: role line for a customer
  ///
  /// In en, this message translates to:
  /// **'Customer account'**
  String get roleCustomer;

  /// Profile: drivers' name and phone are managed by their company
  ///
  /// In en, this message translates to:
  /// **'To change your name or phone number, ask your company.'**
  String get driverContactNote;

  /// Profile: driver's vehicle section heading
  ///
  /// In en, this message translates to:
  /// **'Vehicle'**
  String get vehicleTitle;

  /// Field and row label: kind of vehicle
  ///
  /// In en, this message translates to:
  /// **'Vehicle type'**
  String get vehicleTypeLabel;

  /// Hint for the vehicle type field
  ///
  /// In en, this message translates to:
  /// **'For example: motorbike or Probox'**
  String get vehicleTypeHint;

  /// Field and row label: vehicle plate number
  ///
  /// In en, this message translates to:
  /// **'Plate number'**
  String get plateLabel;

  /// Helper under the plate field
  ///
  /// In en, this message translates to:
  /// **'Leave empty if your vehicle has no plate.'**
  String get plateHint;

  /// Shown when the driver has no plate number saved
  ///
  /// In en, this message translates to:
  /// **'Not set'**
  String get plateNotSet;

  /// Profile: vehicle details are loading
  ///
  /// In en, this message translates to:
  /// **'Loading your vehicle…'**
  String get vehicleLoading;

  /// Profile: vehicle details failed to load
  ///
  /// In en, this message translates to:
  /// **'We couldn\'t load your vehicle.'**
  String get vehicleLoadFailed;

  /// Button and screen title to edit vehicle details
  ///
  /// In en, this message translates to:
  /// **'Edit vehicle'**
  String get editVehicle;

  /// Snackbar after saving vehicle details
  ///
  /// In en, this message translates to:
  /// **'Vehicle details saved.'**
  String get vehicleSaved;

  /// Validation: text too short
  ///
  /// In en, this message translates to:
  /// **'Too short: at least {min} characters.'**
  String tooShort(int min);

  /// Title of the log-out confirmation dialog
  ///
  /// In en, this message translates to:
  /// **'Log out?'**
  String get logOutConfirmTitle;

  /// Body of the log-out confirmation dialog
  ///
  /// In en, this message translates to:
  /// **'You will need your phone number and password to log in again.'**
  String get logOutConfirmBody;

  /// Driver bottom navigation: delivery history tab
  ///
  /// In en, this message translates to:
  /// **'History'**
  String get navHistory;

  /// Driver history screen heading
  ///
  /// In en, this message translates to:
  /// **'Delivery history'**
  String get historyTitle;

  /// Label of the history search field
  ///
  /// In en, this message translates to:
  /// **'Search'**
  String get searchLabel;

  /// Hint in the history search field
  ///
  /// In en, this message translates to:
  /// **'Tracking code, place or recipient'**
  String get historySearchHint;

  /// Status filter chip showing every status
  ///
  /// In en, this message translates to:
  /// **'All'**
  String get filterAll;

  /// History: nothing matches the filter or search
  ///
  /// In en, this message translates to:
  /// **'No deliveries match'**
  String get noMatches;

  /// History: help when nothing matches
  ///
  /// In en, this message translates to:
  /// **'Try another status or search.'**
  String get noMatchesBody;

  /// Button that removes the status filter and search
  ///
  /// In en, this message translates to:
  /// **'Clear filters'**
  String get clearFilters;

  /// Driver history: empty state title
  ///
  /// In en, this message translates to:
  /// **'No deliveries yet'**
  String get noDriverHistory;

  /// Driver history: empty state body
  ///
  /// In en, this message translates to:
  /// **'Deliveries assigned to you will be listed here.'**
  String get noDriverHistoryBody;

  /// History: the next page is loading
  ///
  /// In en, this message translates to:
  /// **'Loading more…'**
  String get historyLoadingMore;

  /// History: the next page failed
  ///
  /// In en, this message translates to:
  /// **'Couldn\'t load more deliveries.'**
  String get historyMoreFailed;

  /// History: shown under the last page
  ///
  /// In en, this message translates to:
  /// **'That\'s every delivery.'**
  String get historyEnd;

  /// Accessibility label of the status filter chips
  ///
  /// In en, this message translates to:
  /// **'Filter by status'**
  String get filterByStatus;

  /// Detail screen title
  ///
  /// In en, this message translates to:
  /// **'Delivery'**
  String get deliveryDetailTitle;

  /// Banner on demonstration deliveries
  ///
  /// In en, this message translates to:
  /// **'Demo record: sample data for the portfolio, not a real delivery.'**
  String get demoRecordBanner;

  /// Short badge on demonstration deliveries
  ///
  /// In en, this message translates to:
  /// **'Demo'**
  String get demoBadge;

  /// Detail load error
  ///
  /// In en, this message translates to:
  /// **'We couldn’t load this delivery.'**
  String get detailLoadFailed;

  /// Progress card title
  ///
  /// In en, this message translates to:
  /// **'Progress'**
  String get progressTitle;

  /// Shown for a cancelled delivery
  ///
  /// In en, this message translates to:
  /// **'This delivery was cancelled.'**
  String get deliveryCancelledBody;

  /// Shown for a failed delivery
  ///
  /// In en, this message translates to:
  /// **'The driver could not deliver: {reason}'**
  String deliveryFailedBody(String reason);

  /// Shown for a delivered delivery
  ///
  /// In en, this message translates to:
  /// **'Delivered. Thank you for using GUDBI.'**
  String get deliveredBody;

  /// Driver card title
  ///
  /// In en, this message translates to:
  /// **'Driver'**
  String get driverTitle;

  /// No driver yet
  ///
  /// In en, this message translates to:
  /// **'Waiting for the company to assign a driver.'**
  String get noDriverYet;

  /// Customer card title for drivers
  ///
  /// In en, this message translates to:
  /// **'Customer'**
  String get customerTitle;

  /// Route card title
  ///
  /// In en, this message translates to:
  /// **'Route'**
  String get routeTitle;

  /// Parcel card title
  ///
  /// In en, this message translates to:
  /// **'Parcel'**
  String get parcelTitle;

  /// Fee label
  ///
  /// In en, this message translates to:
  /// **'Fee'**
  String get feeLabel;

  /// Payment method
  ///
  /// In en, this message translates to:
  /// **'Paid in cash on delivery'**
  String get cashOnDelivery;

  /// Distance
  ///
  /// In en, this message translates to:
  /// **'{km} km'**
  String distanceKm(String km);

  /// Timeline card title
  ///
  /// In en, this message translates to:
  /// **'Timeline'**
  String get timelineTitle;

  /// Who made a change
  ///
  /// In en, this message translates to:
  /// **'by {name}'**
  String timelineBy(String name);

  /// A change made by GUDBI itself
  ///
  /// In en, this message translates to:
  /// **'automatically'**
  String get timelineSystem;

  /// Empty timeline
  ///
  /// In en, this message translates to:
  /// **'No changes yet.'**
  String get timelineEmpty;

  /// Customer cancel button
  ///
  /// In en, this message translates to:
  /// **'Cancel delivery'**
  String get cancelDelivery;

  /// Cancel dialog title
  ///
  /// In en, this message translates to:
  /// **'Cancel this delivery?'**
  String get cancelConfirmTitle;

  /// Cancel dialog body
  ///
  /// In en, this message translates to:
  /// **'The company and the driver are told straight away. This cannot be undone.'**
  String get cancelConfirmBody;

  /// Cancel dialog: keep
  ///
  /// In en, this message translates to:
  /// **'Keep it'**
  String get keepDelivery;

  /// After cancelling
  ///
  /// In en, this message translates to:
  /// **'Delivery cancelled.'**
  String get deliveryCancelledToast;

  /// Driver accept button
  ///
  /// In en, this message translates to:
  /// **'Accept job'**
  String get acceptJob;

  /// Driver decline button
  ///
  /// In en, this message translates to:
  /// **'Decline'**
  String get declineJob;

  /// Decline dialog title
  ///
  /// In en, this message translates to:
  /// **'Decline this job?'**
  String get declineConfirmTitle;

  /// Decline dialog body
  ///
  /// In en, this message translates to:
  /// **'It goes back to your company to assign again.'**
  String get declineConfirmBody;

  /// Driver: picked up
  ///
  /// In en, this message translates to:
  /// **'I have the parcel'**
  String get markPickedUp;

  /// Driver: in transit
  ///
  /// In en, this message translates to:
  /// **'Start the trip'**
  String get markInTransit;

  /// Driver: delivered
  ///
  /// In en, this message translates to:
  /// **'Mark as delivered'**
  String get markDelivered;

  /// Driver: failed
  ///
  /// In en, this message translates to:
  /// **'Could not deliver'**
  String get markFailed;

  /// Delivered dialog title
  ///
  /// In en, this message translates to:
  /// **'Who received the parcel?'**
  String get receivedByTitle;

  /// Delivered dialog field
  ///
  /// In en, this message translates to:
  /// **'Name of the person (optional)'**
  String get receivedByLabel;

  /// Delivered dialog confirm
  ///
  /// In en, this message translates to:
  /// **'Confirm delivery'**
  String get confirmDelivered;

  /// Failed dialog title
  ///
  /// In en, this message translates to:
  /// **'Why could it not be delivered?'**
  String get failReasonTitle;

  /// Failed dialog field
  ///
  /// In en, this message translates to:
  /// **'Reason'**
  String get failReasonLabel;

  /// Failed dialog hint
  ///
  /// In en, this message translates to:
  /// **'For example: nobody at the address'**
  String get failReasonHint;

  /// Failed dialog confirm
  ///
  /// In en, this message translates to:
  /// **'Report failure'**
  String get confirmFailed;

  /// After accepting
  ///
  /// In en, this message translates to:
  /// **'Job accepted. Head to the pickup.'**
  String get jobAccepted;

  /// After declining
  ///
  /// In en, this message translates to:
  /// **'Job declined.'**
  String get jobDeclined;

  /// After a status change
  ///
  /// In en, this message translates to:
  /// **'Status updated.'**
  String get statusSaved;

  /// Invalid transition error
  ///
  /// In en, this message translates to:
  /// **'This delivery has just changed. It has been refreshed.'**
  String get errorStatusChanged;

  /// Not found error
  ///
  /// In en, this message translates to:
  /// **'This delivery could not be found.'**
  String get errorNotFound;

  /// Outside service area
  ///
  /// In en, this message translates to:
  /// **'One of the places is outside the area GUDBI serves.'**
  String get errorOutsideArea;

  /// Company not available
  ///
  /// In en, this message translates to:
  /// **'This company is not taking deliveries right now. Choose another.'**
  String get errorCompanyUnavailable;

  /// Quote loading
  ///
  /// In en, this message translates to:
  /// **'Working out the fee…'**
  String get quoteLoading;

  /// Quote failed
  ///
  /// In en, this message translates to:
  /// **'We couldn’t work out the fee.'**
  String get quoteFailed;

  /// Review: send button
  ///
  /// In en, this message translates to:
  /// **'Send request'**
  String get sendRequest;

  /// After sending
  ///
  /// In en, this message translates to:
  /// **'Request sent. Tracking code {code}.'**
  String requestSent(String code);

  /// Review: payment note
  ///
  /// In en, this message translates to:
  /// **'You pay the driver in cash when the parcel arrives. The fee comes from the company’s prices.'**
  String get reviewPaymentNote;

  /// Validation: a pin is needed
  ///
  /// In en, this message translates to:
  /// **'Put a pin on the map or choose a saved place, so the fee can be worked out.'**
  String get placePinRequired;

  /// Small note that the screen refreshes
  ///
  /// In en, this message translates to:
  /// **'Updates automatically'**
  String get liveUpdating;

  /// Validation: failure reason too short
  ///
  /// In en, this message translates to:
  /// **'Write at least 3 characters.'**
  String get failReasonTooShort;

  /// Badge on the map while the driver's position is updating live
  ///
  /// In en, this message translates to:
  /// **'Live'**
  String get liveBadge;

  /// Under the map: when the driver's position was last received
  ///
  /// In en, this message translates to:
  /// **'Driver position at {time}'**
  String driverSeenAt(String time);

  /// Under the map before the first driver position arrives
  ///
  /// In en, this message translates to:
  /// **'Waiting for the driver’s first position'**
  String get waitingForDriverPosition;

  /// Under the map while the socket is down and the app polls
  ///
  /// In en, this message translates to:
  /// **'Live connection lost. Checking for updates every 10 seconds.'**
  String get liveConnectionLost;

  /// Accessibility label of the driver's marker on the map
  ///
  /// In en, this message translates to:
  /// **'Driver'**
  String get driverOnMap;

  /// Driver home card title while GPS is shared
  ///
  /// In en, this message translates to:
  /// **'Sharing your location'**
  String get sharingOnTitle;

  /// Driver home card body while GPS is shared
  ///
  /// In en, this message translates to:
  /// **'The customer of {code} and your company can see where you are until the delivery ends or you go offline.'**
  String sharingOnBody(String code);

  /// Driver home card: when the last position was sent
  ///
  /// In en, this message translates to:
  /// **'Last sent at {time}'**
  String sharingLastSent(String time);

  /// Driver home card title when location permission is needed
  ///
  /// In en, this message translates to:
  /// **'Allow location to share your trip'**
  String get sharingPermissionTitle;

  /// Driver home card: why location is needed (PRV-01)
  ///
  /// In en, this message translates to:
  /// **'GUDBI uses your location only while you are online with an accepted delivery, so the customer and your company can follow it. Sharing stops when the delivery ends or you go offline.'**
  String get sharingPermissionBody;

  /// Button: asks for the location permission
  ///
  /// In en, this message translates to:
  /// **'Allow location'**
  String get allowLocation;

  /// Driver home card when the permission was denied for good
  ///
  /// In en, this message translates to:
  /// **'Location is blocked for GUDBI. Turn it on in Settings to share your trip.'**
  String get sharingBlockedBody;

  /// Button: opens the system settings
  ///
  /// In en, this message translates to:
  /// **'Open settings'**
  String get openSettings;

  /// Driver home card when the phone's location service is off
  ///
  /// In en, this message translates to:
  /// **'Your phone\'s location is turned off. Turn it on to share your trip.'**
  String get sharingServiceOffBody;

  /// Button: opens the location settings
  ///
  /// In en, this message translates to:
  /// **'Turn on location'**
  String get turnOnLocation;

  /// Accessible name of the wordmark on onboarding, which opens the about sheet
  ///
  /// In en, this message translates to:
  /// **'About GUDBI'**
  String get aboutGudbi;

  /// What GUDBI is, in the about sheet on onboarding
  ///
  /// In en, this message translates to:
  /// **'GUDBI is a delivery and logistics platform: customers request deliveries from registered delivery companies, and the companies’ drivers carry them out.'**
  String get aboutBody;

  /// Skips to the last onboarding page
  ///
  /// In en, this message translates to:
  /// **'Skip'**
  String get onboardingSkip;

  /// Onboarding page 1 title
  ///
  /// In en, this message translates to:
  /// **'Request a delivery'**
  String get onboardingSendTitle;

  /// Onboarding page 1 text: what requesting involves
  ///
  /// In en, this message translates to:
  /// **'Choose a delivery company, mark the pickup and the destination on the map, and send your request.'**
  String get onboardingSendBody;

  /// Onboarding page 2 title
  ///
  /// In en, this message translates to:
  /// **'Follow it on the map'**
  String get onboardingTrackTitle;

  /// Onboarding page 2 text: live tracking, only while the driver shares their location
  ///
  /// In en, this message translates to:
  /// **'Once a driver accepts, see where they are whenever their location is shared, with the road distance left and an estimated arrival time.'**
  String get onboardingTrackBody;

  /// Onboarding page 3 title
  ///
  /// In en, this message translates to:
  /// **'Know when it’s delivered'**
  String get onboardingArrivalTitle;

  /// Onboarding page 3 text: the delivered status is confirmed by the driver (no PIN or signature)
  ///
  /// In en, this message translates to:
  /// **'When the driver confirms the handover in the app, your delivery shows as Delivered straight away.'**
  String get onboardingArrivalBody;

  /// Before the Log in link on onboarding; drivers log in with the account their company created
  ///
  /// In en, this message translates to:
  /// **'Already have an account?'**
  String get welcomeHaveAccount;

  /// Screen-reader text for the page dots
  ///
  /// In en, this message translates to:
  /// **'Page {current} of {total}'**
  String pageOf(int current, int total);

  /// Customer home greeting when the name is unknown
  ///
  /// In en, this message translates to:
  /// **'Hello'**
  String get greetingNoName;

  /// Main action on the customer home: starts a delivery request
  ///
  /// In en, this message translates to:
  /// **'Send a parcel'**
  String get sendParcel;

  /// Opens the Deliveries tab from the customer home
  ///
  /// In en, this message translates to:
  /// **'View all'**
  String get viewAll;

  /// Action on a home card when the driver position can be followed
  ///
  /// In en, this message translates to:
  /// **'Track parcel'**
  String get trackParcel;

  /// Action on a home card before tracking starts
  ///
  /// In en, this message translates to:
  /// **'View details'**
  String get viewDetails;

  /// What happens next, status Assigned
  ///
  /// In en, this message translates to:
  /// **'Assigned to a driver. Waiting for them to accept.'**
  String get nextAssigned;

  /// What happens next, status Accepted
  ///
  /// In en, this message translates to:
  /// **'The driver accepted and is heading to the pickup.'**
  String get nextAccepted;

  /// What happens next, status Picked up
  ///
  /// In en, this message translates to:
  /// **'The driver has collected your parcel.'**
  String get nextPickedUp;

  /// What happens next, status In transit
  ///
  /// In en, this message translates to:
  /// **'Your parcel is on its way to the recipient.'**
  String get nextInTransit;

  /// Tracking panel heading before the parcel is collected
  ///
  /// In en, this message translates to:
  /// **'Driver heading to the pickup'**
  String get legToPickup;

  /// Tracking panel heading after the parcel is collected
  ///
  /// In en, this message translates to:
  /// **'Parcel on its way to the recipient'**
  String get legToRecipient;

  /// Estimated time left, less than one minute
  ///
  /// In en, this message translates to:
  /// **'Under a minute'**
  String get etaUnderMinute;

  /// Estimated time left in minutes
  ///
  /// In en, this message translates to:
  /// **'{minutes} min'**
  String etaMinutes(int minutes);

  /// Estimated time left over an hour
  ///
  /// In en, this message translates to:
  /// **'{hours} h {minutes} min'**
  String etaHoursMinutes(int hours, int minutes);

  /// Road distance left, kilometres with one decimal
  ///
  /// In en, this message translates to:
  /// **'{km} km left by road'**
  String remainingKm(String km);

  /// Road distance left under 1 km
  ///
  /// In en, this message translates to:
  /// **'{metres} m left by road'**
  String remainingM(int metres);

  /// Clock time the driver should reach the stop
  ///
  /// In en, this message translates to:
  /// **'Estimated arrival {time}'**
  String arrivesAround(String time);

  /// Explains that the arrival time is an estimate
  ///
  /// In en, this message translates to:
  /// **'Estimated from the road distance and typical speeds. Traffic and stops can change it.'**
  String get estimateNote;

  /// Screen-reader text for the progress bar of the current leg
  ///
  /// In en, this message translates to:
  /// **'{percent}% of this leg driven'**
  String legProgress(int percent);

  /// Freshness of the driver position, under 10 seconds
  ///
  /// In en, this message translates to:
  /// **'Driver position updated just now'**
  String get updatedJustNow;

  /// Freshness of the driver position, in seconds
  ///
  /// In en, this message translates to:
  /// **'Driver position updated {seconds} s ago'**
  String updatedSecondsAgo(int seconds);

  /// Freshness of the driver position, in minutes
  ///
  /// In en, this message translates to:
  /// **'Driver position updated {minutes} min ago'**
  String updatedMinutesAgo(int minutes);

  /// Shown when the last position is over two minutes old
  ///
  /// In en, this message translates to:
  /// **'No recent update from the driver'**
  String get staleTitle;

  /// Explains that no estimate is shown from an old position
  ///
  /// In en, this message translates to:
  /// **'Last known position at {time}. The estimate returns when a new position arrives.'**
  String staleBody(String time);

  /// Road routing is not available on the server
  ///
  /// In en, this message translates to:
  /// **'An arrival estimate is not available right now. The driver’s position is still shown.'**
  String get routingUnavailable;

  /// The driver or the stop is off the mapped roads
  ///
  /// In en, this message translates to:
  /// **'No road route was found from the driver’s position, so there is no estimate.'**
  String get noRoadRoute;

  /// The route was recalculated after the driver left it
  ///
  /// In en, this message translates to:
  /// **'The driver took a different road. Route updated.'**
  String get rerouted;

  /// A refresh of the estimate failed
  ///
  /// In en, this message translates to:
  /// **'Could not refresh the estimate. Showing the last one.'**
  String get estimateRefreshFailed;

  /// Map button: keep the driver in the centre
  ///
  /// In en, this message translates to:
  /// **'Follow the driver'**
  String get cameraFollow;

  /// Map button: fit the driver, the route and the stop
  ///
  /// In en, this message translates to:
  /// **'Show the whole route'**
  String get cameraOverview;

  /// Title of the delivered receipt
  ///
  /// In en, this message translates to:
  /// **'Parcel delivered'**
  String get parcelDelivered;

  /// Delivered receipt: the destination
  ///
  /// In en, this message translates to:
  /// **'Delivered to {place}'**
  String deliveredTo(String place);

  /// Vehicle kind
  ///
  /// In en, this message translates to:
  /// **'Motorcycle'**
  String get vehicleMotorcycle;

  /// Vehicle kind
  ///
  /// In en, this message translates to:
  /// **'Bicycle'**
  String get vehicleBicycle;

  /// Vehicle kind
  ///
  /// In en, this message translates to:
  /// **'Car'**
  String get vehicleCar;

  /// Vehicle kind
  ///
  /// In en, this message translates to:
  /// **'Van'**
  String get vehicleVan;

  /// Vehicle kind
  ///
  /// In en, this message translates to:
  /// **'Truck'**
  String get vehicleTruck;

  /// Vehicle kind the app does not recognise
  ///
  /// In en, this message translates to:
  /// **'Vehicle'**
  String get vehicleOther;

  /// Note on the map while the first tiles load
  ///
  /// In en, this message translates to:
  /// **'Loading map…'**
  String get mapLoading;

  /// Map tiles failed and none loaded
  ///
  /// In en, this message translates to:
  /// **'The map could not load. Check the internet connection.'**
  String get mapTilesFailed;

  /// Some map tiles failed
  ///
  /// In en, this message translates to:
  /// **'Part of the map did not load'**
  String get mapTilesPartial;

  /// Map button
  ///
  /// In en, this message translates to:
  /// **'Zoom in'**
  String get mapZoomIn;

  /// Map button
  ///
  /// In en, this message translates to:
  /// **'Zoom out'**
  String get mapZoomOut;

  /// Map button: open the map full screen
  ///
  /// In en, this message translates to:
  /// **'Full-screen map'**
  String get mapFullScreen;

  /// Map button: leave full screen
  ///
  /// In en, this message translates to:
  /// **'Close the full-screen map'**
  String get mapCloseFullScreen;

  /// Map button on the driver's map: keep me in the centre
  ///
  /// In en, this message translates to:
  /// **'Follow my position'**
  String get cameraFollowMe;

  /// Button: phone the driver or customer
  ///
  /// In en, this message translates to:
  /// **'Call'**
  String get callAction;

  /// Button: text the driver or customer
  ///
  /// In en, this message translates to:
  /// **'Message'**
  String get messageAction;

  /// The dialer or messages app could not open
  ///
  /// In en, this message translates to:
  /// **'This phone cannot open calls or messages.'**
  String get contactFailed;

  /// Accessibility label of the tracking sheet's handle
  ///
  /// In en, this message translates to:
  /// **'Drag up for details'**
  String get sheetHandle;

  /// Timeline note: the delivery went back to pending and was assigned again
  ///
  /// In en, this message translates to:
  /// **'Assigned again to a driver'**
  String get stepReassigned;

  /// Timeline: a step the delivery never reached because it ended
  ///
  /// In en, this message translates to:
  /// **'Not reached'**
  String get stepNotReached;

  /// Driver map: GUDBI does not have turn instructions
  ///
  /// In en, this message translates to:
  /// **'Follow the highlighted road. Turn-by-turn directions are not available yet.'**
  String get noTurnGuidance;

  /// Expandable list of every recorded event of the delivery
  ///
  /// In en, this message translates to:
  /// **'Full history'**
  String get timelineAllEvents;
}

class _AppLocalizationsDelegate
    extends LocalizationsDelegate<AppLocalizations> {
  const _AppLocalizationsDelegate();

  @override
  Future<AppLocalizations> load(Locale locale) {
    return SynchronousFuture<AppLocalizations>(lookupAppLocalizations(locale));
  }

  @override
  bool isSupported(Locale locale) =>
      <String>['en', 'so'].contains(locale.languageCode);

  @override
  bool shouldReload(_AppLocalizationsDelegate old) => false;
}

AppLocalizations lookupAppLocalizations(Locale locale) {
  // Lookup logic when only language code is specified.
  switch (locale.languageCode) {
    case 'en':
      return AppLocalizationsEn();
    case 'so':
      return AppLocalizationsSo();
  }

  throw FlutterError(
    'AppLocalizations.delegate failed to load unsupported locale "$locale". This is likely '
    'an issue with the localizations generation tool. Please file an issue '
    'on GitHub with a reproducible sample app and the gen-l10n configuration '
    'that was used.',
  );
}
