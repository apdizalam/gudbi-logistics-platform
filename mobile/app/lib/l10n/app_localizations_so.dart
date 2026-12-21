// ignore: unused_import
import 'package:intl/intl.dart' as intl;

import 'app_localizations.dart';

// ignore_for_file: type=lint

/// The translations for Somali (`so`).
class AppLocalizationsSo extends AppLocalizations {
  AppLocalizationsSo([String locale = 'so']) : super(locale);

  @override
  String get appTitle => 'GUDBI';

  @override
  String get tagline => 'Gaarsiin Casri ah. La-socod Toos ah.';

  @override
  String get languageLabel => 'Luqadda';

  @override
  String get languageSomali => 'Soomaali';

  @override
  String get languageEnglish => 'English';

  @override
  String get welcomeLogin => 'Soo gal';

  @override
  String get welcomeRegister => 'Samee akoon macmiil';

  @override
  String get welcomeDriverHint =>
      'Darawalada: ku soo gal akoonka shirkaddaadu ku siisay.';

  @override
  String get backendTitle => 'Xiriirka server-ka';

  @override
  String get backendChecking => 'Waa la hubinayaa...';

  @override
  String backendConnected(String version) {
    return 'Waa ku xiran yahay - API v$version';
  }

  @override
  String backendReported(String status) {
    return 'API-gu wuxuu sheegay \"$status\"';
  }

  @override
  String get backendUnreachable => 'Server-ka lama gaari karo';

  @override
  String get checkAgain => 'Hubi mar kale';

  @override
  String get loginTitle => 'Soo gal';

  @override
  String get loginSubtitle =>
      'Macaamiisha iyo darawaladu waxay isticmaalaan isku meel lagu soo galo.';

  @override
  String get phoneLabel => 'Lambarka taleefanka';

  @override
  String get passwordLabel => 'Erayga sirta ah';

  @override
  String get loginSubmit => 'Soo gal';

  @override
  String get loginToRegister => 'Macmiil cusub? Samee akoon';

  @override
  String get registerTitle => 'Samee akoonkaaga';

  @override
  String get registerSubtitle =>
      'Darawal ma tahay? Shirkaddaada ayaa akoonkaaga samaysa; isticmaal Soo gal.';

  @override
  String get fullNameLabel => 'Magaca oo buuxa';

  @override
  String get registerSubmit => 'Samee akoon';

  @override
  String get registerToLogin => 'Akoon ma leedahay? Soo gal';

  @override
  String get changeTitle => 'Dooro eray sir ah oo adiga kuu gaar ah';

  @override
  String get changeSubtitle =>
      'Waxaad ku soo gashay eray sir ah oo ku meel gaar ah oo shirkaddaadu ku siisay. Dooro mid cusub si aad u sii wadato.';

  @override
  String get currentTempLabel => 'Erayga sirta ah ee ku meel gaarka ah';

  @override
  String get newPasswordLabel => 'Erayga sirta ah ee cusub';

  @override
  String get repeatPasswordLabel => 'Ku celi erayga sirta ah ee cusub';

  @override
  String get passwordsDontMatch => 'Erayada sirta ahi isma mid aha';

  @override
  String get changeSubmit => 'Kaydi oo sii wad';

  @override
  String get logOut => 'Ka bax';

  @override
  String get notSupportedTitle => 'Isticmaal bogga GUDBI ee webka';

  @override
  String get notSupportedBody =>
      'App-kan waxaa loogu talagalay macaamiisha iyo darawalada. Akoonnada shirkadaha iyo maamulka waxay ka galaan bogga GUDBI ee webka.';

  @override
  String get required => 'Waa loo baahan yahay';

  @override
  String get passwordTooShort => 'Ugu yaraan 8 xaraf';

  @override
  String get showPassword => 'Muuji erayga sirta ah';

  @override
  String get hidePassword => 'Qari erayga sirta ah';

  @override
  String inProgress(String label) {
    return '$label, wuu socdaa';
  }

  @override
  String get errorGeneric => 'Wax baa khaldamay. Fadlan mar kale isku day.';

  @override
  String get errorNetwork =>
      'GUDBI lama gaari karo. Hubi internet-kaaga oo mar kale isku day.';

  @override
  String get errorInvalidCredentials =>
      'Lambarka taleefanka ama erayga sirta ah waa khalad.';

  @override
  String get errorPhoneInUse =>
      'Lambarkan taleefanka akoon baa hore loogu sameeyay. Soo gal.';

  @override
  String get errorRateLimited =>
      'Isku day aad u badan. Sug dhowr daqiiqo, kadibna mar kale isku day.';

  @override
  String get errorValidation =>
      'Xogta qaar sax ma aha. Hubi oo mar kale isku day.';

  @override
  String get errorCompanyInactive =>
      'Akoonka shirkaddaadu weli ma shaqaynayo. La xiriir shirkaddaada.';

  @override
  String get errorSessionEnded =>
      'Fadhigaagu wuu dhammaaday. Fadlan mar kale soo gal.';

  @override
  String get errorForbidden => 'Uma lihid fasax aad tan ku gasho.';

  @override
  String get navHome => 'Hoyga';

  @override
  String get navDeliveries => 'Gaarsiinta';

  @override
  String get navProfile => 'Xogtayda';

  @override
  String get navAssignments => 'Hawlaha';

  @override
  String driverFor(String companies) {
    return 'Darawalka $companies';
  }

  @override
  String statusLabel(String status) {
    return 'Xaalad: $status';
  }

  @override
  String get statusPending => 'Sugaya';

  @override
  String get statusAssigned => 'La qoondeeyay';

  @override
  String get statusAccepted => 'La aqbalay';

  @override
  String get statusPickedUp => 'La qaaday';

  @override
  String get statusInTransit => 'Waddada ku jira';

  @override
  String get statusDelivered => 'La gaarsiiyay';

  @override
  String get statusFailed => 'Ma suurtagelin';

  @override
  String get statusCancelled => 'La joojiyay';

  @override
  String get driverAppBar => 'GUDBI Darawal';

  @override
  String greeting(String name) {
    return 'Soo dhawoow, $name';
  }

  @override
  String get customerHomeSubtitle => 'Dir xirmo ama la soco mid jidka ku jira.';

  @override
  String get newDelivery => 'Gaarsiin cusub';

  @override
  String get activeDeliveries => 'Gaarsiinta socota';

  @override
  String get allDeliveries => 'Gaarsiintaada';

  @override
  String get deliveriesLoading => 'Gaarsiintaada waa la soo rarayaa...';

  @override
  String get deliveriesLoadFailed => 'Lama soo rari karin gaarsiintaada.';

  @override
  String get tryAgain => 'Isku day mar kale';

  @override
  String get noActiveDeliveries => 'Ma jiro gaarsiin socota';

  @override
  String get noActiveDeliveriesBody =>
      'Markaad xirmo dirto, halkan ayaad kala socon kartaa.';

  @override
  String get noDeliveries => 'Weli gaarsiin ma jirto';

  @override
  String get noDeliveriesBody =>
      'Gaarsiintaada hadda iyo kuwii hore halkan ayay ka muuqan doonaan.';

  @override
  String deliveryCardLabel(String code, String status, String from, String to) {
    return 'Gaarsiin $code, $status, laga bilaabo $from ilaa $to';
  }

  @override
  String get deliveryFrom => 'Ka';

  @override
  String get deliveryTo => 'Ku';

  @override
  String get availabilityOnline => 'Waad khadka ku jirtaa';

  @override
  String get availabilityOnlineBody =>
      'Shirkaddaadu way kuu soo diri kartaa shaqooyin cusub.';

  @override
  String get availabilityOffline => 'Khadka kama jirtid';

  @override
  String get availabilityOfflineBody =>
      'Khadka gal si aad shaqooyin cusub u hesho.';

  @override
  String get availabilitySwitch => 'Diyaar u ah shaqooyin';

  @override
  String availabilityFailed(String reason) {
    return 'Xaaladdaada lama beddeli karin. $reason';
  }

  @override
  String get todaysJobs => 'Shaqooyinka maanta';

  @override
  String get jobsLoading => 'Shaqooyinkaaga waa la soo rarayaa...';

  @override
  String get jobsLoadFailed => 'Lama soo rari karin shaqooyinkaaga.';

  @override
  String get noJobs => 'Hadda shaqo ma jirto';

  @override
  String get noJobsOnlineBody =>
      'Shaqooyinka cusub ee shirkaddaadu halkan ayay ka soo muuqan doonaan.';

  @override
  String get noJobsOfflineBody =>
      'Khadka gal si aad u bilowdo helitaanka shaqooyinka.';

  @override
  String stepOf(int current, int total) {
    return 'Tallaabo $current ee $total';
  }

  @override
  String get stepCompany => 'Dooro shirkad';

  @override
  String get stepPlaces => 'Meesha laga qaado iyo meesha loo geeyo';

  @override
  String get stepParcel => 'Qofka loo dirayo iyo xirmada';

  @override
  String get back => 'Dib u noqo';

  @override
  String get continueAction => 'Sii wad';

  @override
  String get reviewAction => 'Dib u eeg';

  @override
  String get companiesLoading => 'Shirkadaha waa la soo rarayaa...';

  @override
  String get companiesLoadFailed => 'Shirkadaha lama soo rari karin.';

  @override
  String get noCompanies => 'Hadda shirkad diyaar ah ma jirto';

  @override
  String get noCompaniesBody =>
      'Shirkaduhu halkan ayay ka muuqdaan marka ay deegaankaaga u adeegaan. Fadlan mar dambe isku day.';

  @override
  String get companyRequired => 'Dooro shirkad si aad u sii wadato.';

  @override
  String get pickup => 'Meesha laga qaadayo';

  @override
  String get destination => 'Meesha loo geynayo';

  @override
  String get pickOnMap => 'Khariidadda ka dooro';

  @override
  String get savedPlaces => 'Meelaha la keydiyay';

  @override
  String get pinOnMap => 'Calaamad khariidadda ku taal';

  @override
  String get removePin => 'Ka saar calaamadda';

  @override
  String get saveThisPlace => 'Keydi meeshan';

  @override
  String get landmarkLabel => 'Calaamad ama sharaxaad';

  @override
  String get landmarkHint =>
      'Tusaale: suuqa dhexe gadaashiisa, albaabka buluugga ah';

  @override
  String get landmarkTooShort => 'Meesha ku sharax dhawr eray oo kale.';

  @override
  String get samePlace =>
      'Meesha laga qaadayo iyo meesha loo geynayo isku mid ma noqon karaan.';

  @override
  String get mapPickerHint =>
      'Khariidadda dhaqaaji ilaa calaamaddu meesha saxda ah ku dhacdo, ama taabo meesha.';

  @override
  String get useThisSpot => 'Isticmaal meeshan';

  @override
  String get savedPlacesFailed => 'Meelaha aad keydisay lama soo rari karin.';

  @override
  String get noSavedPlaces => 'Weli meel la keydiyay ma jirto';

  @override
  String get noSavedPlacesBody =>
      'Khariidadda ka dooro meel, kadibna dooro Keydi meeshan.';

  @override
  String get placeLabel => 'Magaca meesha';

  @override
  String get placeLabelHint => 'Tusaale: Guriga, Dukaanka';

  @override
  String get save => 'Keydi';

  @override
  String get cancel => 'Jooji';

  @override
  String placeSaved(String label) {
    return 'Waxaa loo keydiyay $label.';
  }

  @override
  String placeSaveFailed(String reason) {
    return 'Meesha lama keydin karin. $reason';
  }

  @override
  String get recipientName => 'Magaca qofka loo dirayo';

  @override
  String get recipientPhone => 'Lambarka taleefanka qofka loo dirayo';

  @override
  String get phoneInvalid =>
      'Geli lambar taleefan oo leh 7 ilaa 15 tiro, tusaale +252 63 4000001.';

  @override
  String get parcelDescription => 'Maxaad diraysaa?';

  @override
  String get parcelHint => 'Tusaale: dukumiintiyo, sanduuq yar oo dhar ah';

  @override
  String get parcelSize => 'Cabbirka xirmada';

  @override
  String get sizeSmall => 'Yar';

  @override
  String get sizeSmallHint => 'Boorso ayuu ku qaadayaa';

  @override
  String get sizeMedium => 'Dhexdhexaad';

  @override
  String get sizeMediumHint => 'Sanduuq uu hal qof qaadi karo';

  @override
  String get sizeLarge => 'Weyn';

  @override
  String get sizeLargeHint => 'Wuxuu u baahan yahay laba qof ama gaadhi';

  @override
  String get sizeRequired => 'Dooro cabbirka xirmada.';

  @override
  String get notesLabel => 'Qoraal darawalka loogu talagalay (ikhtiyaari)';

  @override
  String tooLong(int max) {
    return 'Aad bay u dheer tahay: ugu badnaan $max xaraf.';
  }

  @override
  String get reviewTitle => 'Hubi codsigaaga';

  @override
  String get reviewCompany => 'Shirkadda';

  @override
  String get reviewRecipient => 'Qofka loo dirayo';

  @override
  String get reviewParcel => 'Xirmada';

  @override
  String get reviewNotes => 'Qoraal';

  @override
  String get editRequest => 'Dib ugu noqo si aad wax uga beddesho';

  @override
  String get roleCustomer => 'Akoon macmiil';

  @override
  String get driverContactNote =>
      'Si aad u beddesho magacaaga ama lambarka taleefanka, la xiriir shirkaddaada.';

  @override
  String get vehicleTitle => 'Gaadhiga';

  @override
  String get vehicleTypeLabel => 'Nooca gaadhiga';

  @override
  String get vehicleTypeHint => 'Tusaale: mooto ama Probox';

  @override
  String get plateLabel => 'Lambarka taargada';

  @override
  String get plateHint =>
      'Banaan ka dhig haddii gaadhigaagu aanu taargo lahayn.';

  @override
  String get plateNotSet => 'Lama gelin';

  @override
  String get vehicleLoading => 'Gaadhigaaga waa la soo rarayaa…';

  @override
  String get vehicleLoadFailed => 'Gaadhigaaga lama soo rari karin.';

  @override
  String get editVehicle => 'Wax ka beddel gaadhiga';

  @override
  String get vehicleSaved => 'Xogta gaadhiga waa la keydiyay.';

  @override
  String tooShort(int min) {
    return 'Aad bay u gaaban tahay: ugu yaraan $min xaraf.';
  }

  @override
  String get logOutConfirmTitle => 'Ma ka baxaysaa?';

  @override
  String get logOutConfirmBody =>
      'Waxaad u baahan doontaa lambarka taleefankaaga iyo eraygaaga sirta ah si aad mar kale u gasho.';

  @override
  String get navHistory => 'Taariikhda';

  @override
  String get historyTitle => 'Taariikhda gaarsiinta';

  @override
  String get searchLabel => 'Raadi';

  @override
  String get historySearchHint =>
      'Koodka raadraaca, meesha ama qofka loo dirayo';

  @override
  String get filterAll => 'Dhammaan';

  @override
  String get noMatches => 'Wax gaarsiin ah oo u dhigma ma jiro';

  @override
  String get noMatchesBody => 'Isku day xaalad kale ama raadin kale.';

  @override
  String get clearFilters => 'Tirtir shaandheynta';

  @override
  String get noDriverHistory => 'Weli gaarsiin ma jirto';

  @override
  String get noDriverHistoryBody =>
      'Gaarsiinta laguu xilsaaro halkan ayay ku soo bixi doontaa.';

  @override
  String get historyLoadingMore => 'Wax kale ayaa la soo rarayaa…';

  @override
  String get historyMoreFailed => 'Gaarsiin kale lama soo rari karin.';

  @override
  String get historyEnd => 'Taasi waa gaarsiinta oo dhan.';

  @override
  String get filterByStatus => 'Ku shaandhee xaaladda';

  @override
  String get deliveryDetailTitle => 'Gaarsiin';

  @override
  String get demoRecordBanner =>
      'Xog tijaabo ah: tusaale loogu talagalay bandhigga, ma aha gaarsiin dhab ah.';

  @override
  String get demoBadge => 'Tijaabo';

  @override
  String get detailLoadFailed => 'Gaarsiintan lama soo dejin karin.';

  @override
  String get progressTitle => 'Horumarka';

  @override
  String get deliveryCancelledBody => 'Gaarsiintan waa la joojiyay.';

  @override
  String deliveryFailedBody(String reason) {
    return 'Darawalku ma gaarsiin karin: $reason';
  }

  @override
  String get deliveredBody =>
      'Waa la gaarsiiyay. Waad ku mahadsan tahay isticmaalka GUDBI.';

  @override
  String get driverTitle => 'Darawalka';

  @override
  String get noDriverYet =>
      'Waxaa la sugayaa in shirkaddu darawal u qoondeyso.';

  @override
  String get customerTitle => 'Macmiilka';

  @override
  String get routeTitle => 'Waddada';

  @override
  String get parcelTitle => 'Xirmada';

  @override
  String get feeLabel => 'Lacagta';

  @override
  String get cashOnDelivery => 'Lacag caddaan ah marka la gaarsiiyo';

  @override
  String distanceKm(String km) {
    return '$km km';
  }

  @override
  String get timelineTitle => 'Taariikhda';

  @override
  String timelineBy(String name) {
    return 'waxaa sameeyay $name';
  }

  @override
  String get timelineSystem => 'si toos ah';

  @override
  String get timelineEmpty => 'Wax isbeddel ah weli ma jiraan.';

  @override
  String get cancelDelivery => 'Jooji gaarsiinta';

  @override
  String get cancelConfirmTitle => 'Ma joojinaysaa gaarsiintan?';

  @override
  String get cancelConfirmBody =>
      'Shirkadda iyo darawalka isla markiiba waa la ogeysiinayaa. Dib looma celin karo.';

  @override
  String get keepDelivery => 'Ha joojin';

  @override
  String get deliveryCancelledToast => 'Gaarsiinta waa la joojiyay.';

  @override
  String get acceptJob => 'Aqbal shaqada';

  @override
  String get declineJob => 'Diid';

  @override
  String get declineConfirmTitle => 'Ma diidaysaa shaqadan?';

  @override
  String get declineConfirmBody =>
      'Waxay dib ugu noqonaysaa shirkaddaada si mar kale loo qoondeeyo.';

  @override
  String get markPickedUp => 'Xirmada waan qaatay';

  @override
  String get markInTransit => 'Bilow safarka';

  @override
  String get markDelivered => 'Calaamadee in la gaarsiiyay';

  @override
  String get markFailed => 'Lama gaarsiin karin';

  @override
  String get receivedByTitle => 'Yaa qaatay xirmada?';

  @override
  String get receivedByLabel => 'Magaca qofka (ikhtiyaari)';

  @override
  String get confirmDelivered => 'Xaqiiji gaarsiinta';

  @override
  String get failReasonTitle => 'Maxaa loo gaarsiin waayay?';

  @override
  String get failReasonLabel => 'Sababta';

  @override
  String get failReasonHint => 'Tusaale: ciwaanka qofna kuma jiro';

  @override
  String get confirmFailed => 'Soo sheeg guul-darrada';

  @override
  String get jobAccepted =>
      'Shaqada waa la aqbalay. U dhaqaaq goobta laga qaadayo.';

  @override
  String get jobDeclined => 'Shaqada waa la diiday.';

  @override
  String get statusSaved => 'Xaaladda waa la cusboonaysiiyay.';

  @override
  String get errorStatusChanged =>
      'Gaarsiintan hadda ayay isbeddeshay. Waa la cusboonaysiiyay.';

  @override
  String get errorNotFound => 'Gaarsiintan lama helin.';

  @override
  String get errorOutsideArea =>
      'Mid ka mid ah goobaha wuu ka baxsan yahay aagga GUDBI ka shaqeyso.';

  @override
  String get errorCompanyUnavailable =>
      'Shirkaddan hadda ma qaadanayso gaarsiimo. Dooro mid kale.';

  @override
  String get quoteLoading => 'Lacagta ayaa la xisaabinayaa…';

  @override
  String get quoteFailed => 'Lacagta lama xisaabin karin.';

  @override
  String get sendRequest => 'Dir codsiga';

  @override
  String requestSent(String code) {
    return 'Codsiga waa la diray. Koodka raadraaca $code.';
  }

  @override
  String get reviewPaymentNote =>
      'Darawalka ayaad lacag caddaan ah siinaysaa marka xirmadu timaado. Lacagta waxay ka timaaddaa qiimaha shirkadda.';

  @override
  String get placePinRequired =>
      'Calaamad ku dhig khariidadda ama dooro goob la keydiyay, si lacagta loo xisaabiyo.';

  @override
  String get liveUpdating => 'Si toos ah ayuu isu cusboonaysiiyaa';

  @override
  String get failReasonTooShort => 'Qor ugu yaraan 3 xaraf.';

  @override
  String get liveBadge => 'Toos';

  @override
  String driverSeenAt(String time) {
    return 'Goobta darawalka $time';
  }

  @override
  String get waitingForDriverPosition =>
      'Waxaa la sugayaa goobta ugu horraysa ee darawalka';

  @override
  String get liveConnectionLost =>
      'Xiriirka tooska ah wuu go’ay. 10-kii ilbiriqsi kasta ayaa la hubinayaa wax cusub.';

  @override
  String get driverOnMap => 'Darawalka';

  @override
  String get sharingOnTitle => 'Goobtaada waa la wadaagayaa';

  @override
  String sharingOnBody(String code) {
    return 'Macmiilka $code iyo shirkaddaadu waxay arki karaan meesha aad joogto ilaa gaarsiintu dhammaato ama aad ka baxdo khadka.';
  }

  @override
  String sharingLastSent(String time) {
    return 'Markii ugu dambeysay la diray $time';
  }

  @override
  String get sharingPermissionTitle =>
      'Oggolow goobta si aad u wadaagto safarkaaga';

  @override
  String get sharingPermissionBody =>
      'GUDBI waxay isticmaashaa goobtaada oo keliya marka aad khadka joogto oo aad haysato gaarsiin la aqbalay, si macmiilka iyo shirkaddaadu ula socdaan. Wadaagistu way joogsataa marka gaarsiintu dhammaato ama aad ka baxdo khadka.';

  @override
  String get allowLocation => 'Oggolow goobta';

  @override
  String get sharingBlockedBody =>
      'Goobta waa u xiran tahay GUDBI. Ka shid Dejinta si aad u wadaagto safarkaaga.';

  @override
  String get openSettings => 'Fur dejinta';

  @override
  String get sharingServiceOffBody =>
      'Goobta taleefankaagu way dansan tahay. Shid si aad u wadaagto safarkaaga.';

  @override
  String get turnOnLocation => 'Shid goobta';

  @override
  String get aboutGudbi => 'Ku saabsan GUDBI';

  @override
  String get aboutBody =>
      'GUDBI waa nidaam gaarsiin iyo saadka: macaamiishu waxay gaarsiin ka codsadaan shirkadaha gaarsiinta ee diiwaangashan, darawalada shirkadahaas ayaana fuliya.';

  @override
  String get onboardingSkip => 'Ka gudub';

  @override
  String get onboardingSendTitle => 'Codso gaarsiin';

  @override
  String get onboardingSendBody =>
      'Dooro shirkad gaarsiin, khariidadda ku calaamadee meesha laga qaadayo iyo meesha loo geynayo, kadibna dir codsigaaga.';

  @override
  String get onboardingTrackTitle => 'Khariidadda kala soco';

  @override
  String get onboardingTrackBody =>
      'Marka darawal aqbalo, arag meesha uu joogo mar kasta oo goobtiisa la wadaago, iyo masaafada waddada ee ka hadhay iyo waqtiga la filayo inuu yimaado.';

  @override
  String get onboardingArrivalTitle => 'Ogow marka la gaarsiiyo';

  @override
  String get onboardingArrivalBody =>
      'Marka darawalku app-ka ku xaqiijiyo inuu xirmada dhiibay, gaarsiintaadu isla markiiba waxay noqonaysaa “La gaarsiiyay”.';

  @override
  String get welcomeHaveAccount => 'Akoon ma leedahay?';

  @override
  String pageOf(int current, int total) {
    return 'Bogga $current ee $total';
  }

  @override
  String get greetingNoName => 'Soo dhawoow';

  @override
  String get sendParcel => 'Dir xirmo';

  @override
  String get viewAll => 'Dhammaan eeg';

  @override
  String get trackParcel => 'La soco xirmada';

  @override
  String get viewDetails => 'Eeg faahfaahinta';

  @override
  String get nextAssigned =>
      'Darawal ayaa loo qoondeeyay. Waxaa la sugayaa inuu aqbalo.';

  @override
  String get nextAccepted =>
      'Darawalku wuu aqbalay, wuxuuna u socdaa meesha laga qaadayo.';

  @override
  String get nextPickedUp => 'Darawalku wuu qaatay xirmadaada.';

  @override
  String get nextInTransit => 'Xirmadaadu waxay u socotaa qofka loo dirayo.';

  @override
  String get legToPickup => 'Darawalku wuxuu u socdaa meesha laga qaadayo';

  @override
  String get legToRecipient => 'Xirmadu waxay u socotaa qofka loo dirayo';

  @override
  String get etaUnderMinute => 'Wax ka yar hal daqiiqo';

  @override
  String etaMinutes(int minutes) {
    return '$minutes daqiiqo';
  }

  @override
  String etaHoursMinutes(int hours, int minutes) {
    return '$hours saac iyo $minutes daqiiqo';
  }

  @override
  String remainingKm(String km) {
    return '$km km oo waddo ah ayaa ka hadhay';
  }

  @override
  String remainingM(int metres) {
    return '$metres m oo waddo ah ayaa ka hadhay';
  }

  @override
  String arrivesAround(String time) {
    return 'Waqtiga la filayo inuu yimaado $time';
  }

  @override
  String get estimateNote =>
      'Waxaa lagu qiyaasay masaafada waddada iyo xawaaraha caadiga ah. Socodka gaadiidka iyo joogsiyadu way beddeli karaan.';

  @override
  String legProgress(int percent) {
    return '$percent% jidkan waa la maray';
  }

  @override
  String get updatedJustNow => 'Goobta darawalka hadda ayaa la cusboonaysiiyay';

  @override
  String updatedSecondsAgo(int seconds) {
    return 'Goobta darawalka waxaa la cusboonaysiiyay $seconds ilbiriqsi kahor';
  }

  @override
  String updatedMinutesAgo(int minutes) {
    return 'Goobta darawalka waxaa la cusboonaysiiyay $minutes daqiiqo kahor';
  }

  @override
  String get staleTitle => 'Wax cusub lagama helin darawalka muddo';

  @override
  String staleBody(String time) {
    return 'Goobtii ugu dambaysay waxay ahayd $time. Qiyaastu way soo laabanaysaa marka goob cusub timaado.';
  }

  @override
  String get routingUnavailable =>
      'Qiyaasta waqtiga imaatinka hadda lama heli karo. Goobta darawalka weli waa la muujinayaa.';

  @override
  String get noRoadRoute =>
      'Waddo laga maro goobta darawalka lama helin, sidaas darteed qiyaas ma jirto.';

  @override
  String get rerouted =>
      'Darawalku waddo kale ayuu qaaday. Waddada waa la cusboonaysiiyay.';

  @override
  String get estimateRefreshFailed =>
      'Qiyaasta lama cusboonaysiin karin. Tii ugu dambaysay ayaa muuqata.';

  @override
  String get cameraFollow => 'La soco darawalka';

  @override
  String get cameraOverview => 'Muuji waddada oo dhan';

  @override
  String get parcelDelivered => 'Xirmada waa la gaarsiiyay';

  @override
  String deliveredTo(String place) {
    return 'Waxaa la gaarsiiyay $place';
  }

  @override
  String get vehicleMotorcycle => 'Mooto';

  @override
  String get vehicleBicycle => 'Baaskiil';

  @override
  String get vehicleCar => 'Baabuur';

  @override
  String get vehicleVan => 'Gaadhi faan';

  @override
  String get vehicleTruck => 'Gaadhi xamuul';

  @override
  String get vehicleOther => 'Gaadhi';

  @override
  String get mapLoading => 'Khariidadda ayaa soo degaysa…';

  @override
  String get mapTilesFailed =>
      'Khariidadda lama soo dejin karin. Hubi xidhiidhka internetka.';

  @override
  String get mapTilesPartial => 'Qayb khariidadda ka mid ah ma soo degin';

  @override
  String get mapZoomIn => 'Soo dhawee';

  @override
  String get mapZoomOut => 'Ka fogee';

  @override
  String get mapFullScreen => 'Khariidad shaashad buuxda ah';

  @override
  String get mapCloseFullScreen => 'Xidh khariidadda shaashadda buuxda';

  @override
  String get cameraFollowMe => 'La soco meesha aan joogo';

  @override
  String get callAction => 'Wac';

  @override
  String get messageAction => 'Fariin';

  @override
  String get contactFailed => 'Taleefankani ma furi karo wicitaan ama fariin.';

  @override
  String get sheetHandle => 'Kor u jiid si aad u aragto faahfaahinta';

  @override
  String get stepReassigned => 'Mar kale ayaa darawal loo xilsaaray';

  @override
  String get stepNotReached => 'Lama gaadhin';

  @override
  String get noTurnGuidance =>
      'Raac waddada la calaamadeeyay. Tilmaamaha leexashada weli lama hayo.';

  @override
  String get timelineAllEvents => 'Taariikhda oo dhan';
}
