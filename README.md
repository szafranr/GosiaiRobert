# Gosia i Robert

Podgląd w katalogu głównym przez `python -m http.server 8000 --bind 127.0.0.1` pod http://127.0.0.1:8000/. Można też otworzyć index.html bezpośrednio. Nie udostępniaj katalogu roboczego w sieci, zawiera prywatny plik assets/uklad_stolikow.json. Plik jest ignorowany przez Git i pomijany przy publikacji.

## Źródła i decyzje

Zgodnie z aktualizacją pary wesele kończy się 16 stycznia 2027 o 03:00. W planie pozostawiamy przekreśloną pierwotną godzinę 01:00 z zaproszeń.

Dane z sąsiedniego projektu Zaproszenia (uroczystosc.txt i adresy.txt). Akwarele i kroje z Wzór/Propozycje/Eustoma i wisteria, wariant 36. Cormorant Garamond w nagłówkach, Work Sans w tekście, Great Vibes w podpisie. Licencje OFL w assets/fonts. Papier #fffcf8, biel #ffffff, tekst #38312d, akcent #795225.

    [monogram      nawigacja          ]
    [kwiaty    imiona i data    kwiaty]
    [informacje → plan → dojazd → noclegi → zdjęcia]

Na komputerze menu jest wyśrodkowane względem okna. Tekst zaproszenia, data i miasto mają wspólną oś, a adresy są wyśrodkowane w kolumnie obok mapy.

Wszystkie zasoby są lokalne. Schemat Warszawy oraz mapki parkingów przy Pałacu Ślubów (`assets/img/parking-palac.svg`) i wjazdu od Al. Krakowskiej na bezpłatny parking za Hotelem Lord (szlaban od ul. Sabały to wyjazd i wjazd dla dużych pojazdów) (`assets/img/parking-lord.svg`) są orientacyjne i oparte na geometrii ulic OpenStreetMap. Google Maps i rezerwacje hotelu otwierają się dopiero po kliknięciu. Menu działa też bez skryptu jako lista odnośników.

## Przed publikacją

- Podłącz zdalne repozytorium. Sprawdź możliwość publicznego udostępnienia grafiki i danych uroczystości. Dyrektywa noindex jest prośbą do wyszukiwarek, strona pozostaje publiczna.
- Potwierdź zasady noclegów. Nie zakładamy rezerwacji grupowej.
- Do zbierania zdjęć i filmów wykorzystujemy podstronę zdjecia.html połączoną przez wdrożony Google Apps Script z prywatnym kontem Google Drive (5 TB). Po weselu zamknij zbiórkę w skrypcie. [Zdjęcia Google](https://support.google.com/photos/answer/6131416?hl=pl) można wykorzystać później do udostępnienia wybranych zdjęć.

## Podłączenie zdjęć

1. Zaloguj się na konto Google z Dyskiem 5 TB, otwórz https://script.google.com, utwórz nowy projekt i wklej zawartość `tools/google-apps-script.gs`.
2. Uruchom w edytorze funkcję `przygotujFolder` i przyznaj uprawnienia — skrypt utworzy nieudostępniony nikomu folder główny `Wesele Gosi i Roberta – Zdjęcia gości` (widoczny wyłącznie dla właściciela konta).
3. Wybierz Wdróż → Nowe wdrożenie → Aplikacja internetowa (`Wykonuj jako: Ja`, `Kto ma dostęp: Każdy`) i wklej otrzymany adres `/exec` do pola `KONFIGURACJA.endpoint` w `assets/js/zdjecia.js`.
4. Sprawdź wysyłkę zdjęcia i filmu z telefonu w oknie prywatnym. Po zakończeniu zbiórki ustaw `COLLECTION_OPEN: false` w skrypcie lub zarchiwizuj wdrożenie w Apps Script.

Goście nie muszą mieć konta Google ani się logować. Skrypt nie przekazuje przeglądarce tokenu OAuth, lecz generuje jednorazowe adresy sesji Google Drive Resumable Upload — gość może wyłącznie wgrać plik w oryginalnej jakości (także duże wideo 4K), bez możliwości przeglądania lub usuwania zawartości Dysku. Wpisanie imienia tworzy podfolder z podpisem, a brak podpisu grupuje wrzutki z danego urządzenia w osobny podfolder sesji (późniejsze dopisanie imienia na tym samym telefonie automatycznie aktualizuje nazwę folderu sesji).

Kod QR wygenerujesz lokalnie poleceniem `node tools/zdjecia-qr.mjs` (zapisuje `assets/img/qr-zdjecia.svg`; opcjonalnie `--stolik 3`, `--klucz ...`, `--wyjscie ...`). Szablon dwóch tabliczek A6 do wydruku na arkuszu A4 znajduje się w `docs/tabliczka-qr.html`. Sposoby zaimportowania zebranych plików z Dysku do aplikacji Zdjęcia Google opisano w `google_sync.md`.

## Prywatny licznik odwiedzin

Skrypt `assets/js/licznik.js` (podpięty na `index.html`, `plan.html`, `menu.html`, `stoliki.html` i `zdjecia.html`) wysyła anonimowe zliczenie odsłony oraz flagę unikalnego urządzenia (`localStorage`) do tego samego wdrożenia `tools/google-apps-script.gs`. Lokalny podgląd na `127.0.0.1` jest automatycznie pomijany (chyba że dopiszesz `?test_licznik=1`).

Aby aktywować licznik po aktualizacji `tools/google-apps-script.gs`, wklej nową wersję w Apps Script, opcjonalnie ustaw własne hasło w `STATS_KEY` i wybierz **Wdróż → Zarządzaj wdrożeniami → Edytuj → Nowa wersja → Wdróż** (adres `/exec` pozostaje bez zmian). Statystyki sprawdzisz w edytorze Apps Script funkcją `pokazStatystyki` (a wyzerujesz przez `wyzerujStatystyki`) lub w przeglądarce pod `<adres_exec>?widok=statystyki&tajny=<STATS_KEY>`.

## Stolik gościa

Po każdej zmianie prywatnego planu uruchom w katalogu projektu `node tools/stoliki.mjs` i zapisz w Git wygenerowany assets/js/przydzial.js. Generator sprawdza przypisania i odrzuca powtórzone dane, brak miejsc oraz niestandardowe nazwy stolików. Plik źródłowy zachowaj lokalnie. Kolejni współpracownicy potrzebują go tylko do aktualizacji przydziałów.

Strona stoliki.html działa przez HTTPS, localhost lub lokalny plik w przeglądarce z Web Crypto. Wyszukiwanie ignoruje wielkość liter, polskie znaki i nadmiarowe odstępy. Formularz nie wysyła zapytania do serwera. Publiczny indeks zawiera skróty PBKDF2 i przypisane stoły. Można sprawdzać domysły dotyczące nazwisk, także offline. Pełne imię i nazwisko nie potwierdza tożsamości gościa.

## Kontrola zmian

Sprawdź szerokości 320, 390 i 1350 px, przejdź przez menu klawiaturą i otwórz obie trasy. Jednoliterowe spójniki i przyimki (`a`, `i`, `o`, `u`, `w`, `z`) łącz z kolejnym wyrazem twardą spacją (`&nbsp;`), aby nie zostawały na końcu wiersza.

## GitHub Pages

Źródłem publikacji jest GitHub Actions z wymuszonym HTTPS dla gosiairobert.pl. Publikacja bezpośrednio z gałęzi omija przygotowanie plików. Jeśli Pages zwróci adres HTTP, workflow zachowuje domenę i ścieżkę, a do plików wpisuje adres HTTPS.

W Settings → Pages wybierz GitHub Actions. Po wypchnięciu gałęzi main lub ręcznym uruchomieniu publikacji workflow .github/workflows/pages.yml kopiuje wybrane katalogi zasobów oraz publiczne pliki strony głównej i podstron. W kopii podmienia https://example.invalid/ na aktualny adres Pages i ustawia bazę strony 404, również dla zagnieżdżonych adresów. Po zmianie domeny ponów publikację. Na współdzielonej domenie github.io plik robots.txt w podkatalogu nie steruje robotami dla całej domeny.

Zachowujemy noindex dla prywatności pary. Jeśli strona ma się pojawiać w wyszukiwarkach, usuń tę dyrektywę w index.html po uzgodnieniu z parą.
