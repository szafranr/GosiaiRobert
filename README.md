# Gosia i Robert

Podgląd w katalogu głównym przez `python -m http.server 8000 --bind 127.0.0.1` pod http://127.0.0.1:8000/. Można też otworzyć index.html bezpośrednio. Nie udostępniaj katalogu roboczego w sieci, zawiera prywatny plik assets/uklad_stolikow.json. Plik jest ignorowany przez Git i pomijany przy publikacji.

## Źródła i decyzje

Zgodnie z aktualizacją pary wesele kończy się 16 stycznia 2027 o 03:00. W planie pozostawiamy przekreśloną pierwotną godzinę 01:00 z zaproszeń.

Dane z sąsiedniego projektu Zaproszenia (uroczystosc.txt i adresy.txt). Akwarele i kroje z Wzór/Propozycje/Eustoma i wisteria, wariant 36. Cormorant Garamond w nagłówkach, Work Sans w tekście, Great Vibes w podpisie. Licencje OFL w assets/fonts. Papier #fffcf8, biel #ffffff, tekst #38312d, akcent #795225.

    [monogram      nawigacja          ]
    [kwiaty    imiona i data    kwiaty]
    [informacje → plan → dojazd → noclegi → zdjęcia]

Na komputerze menu jest wyśrodkowane względem okna. Tekst zaproszenia, data i miasto mają wspólną oś, a adresy są wyśrodkowane w kolumnie obok mapy.

Wszystkie zasoby są lokalne. Schemat Warszawy jest orientacyjny. Google Maps i rezerwacje hotelu otwierają się dopiero po kliknięciu. Menu działa też bez skryptu jako lista odnośników.

## Przed publikacją

- Podłącz zdalne repozytorium. Sprawdź możliwość publicznego udostępnienia grafiki i danych uroczystości. Dyrektywa noindex jest prośbą do wyszukiwarek, strona pozostaje publiczna.
- Potwierdź zasady noclegów. Nie zakładamy rezerwacji grupowej.
- Do zbierania zdjęć wybieramy [Dropbox File Request](https://help.dropbox.com/share/create-file-request). Goście mogą wysyłać bez konta. [Zdjęcia Google](https://support.google.com/photos/answer/6131416?hl=pl) można wykorzystać później do udostępnienia wybranych zdjęć.

## Podłączenie zdjęć

W Dropbox utwórz prośbę o pliki i skopiuj jej link. W index.html zastąp akapit o id album odnośnikiem z tekstem „Prześlij zdjęcia i filmy” i tym adresem. Sprawdź wysyłkę w prywatnym oknie telefonu. Każdy z linkiem może przesłać pliki, więc po zbiórce zamknij prośbę. Sprawdź wolne miejsce przed weselem. W Basic, Plus i Family limit wynosi 2 GB na plik.

## Stolik gościa

Po każdej zmianie prywatnego planu uruchom w katalogu projektu `node tools/stoliki.mjs` i zapisz w Git wygenerowany assets/js/przydzial.js. Generator sprawdza przypisania i odrzuca powtórzone dane, brak miejsc oraz niestandardowe nazwy stolików. Plik źródłowy zachowaj lokalnie. Kolejni współpracownicy potrzebują go tylko do aktualizacji przydziałów.

Strona stoliki.html działa przez HTTPS, localhost lub lokalny plik w przeglądarce z Web Crypto. Wyszukiwanie ignoruje wielkość liter, polskie znaki i nadmiarowe odstępy. Formularz nie wysyła zapytania do serwera. Publiczny indeks zawiera skróty PBKDF2 i przypisane stoły. Można sprawdzać domysły dotyczące nazwisk, także offline. Pełne imię i nazwisko nie potwierdza tożsamości gościa.

## Kontrola zmian

Sprawdź szerokości 320, 390 i 1350 px, przejdź przez menu klawiaturą i otwórz obie trasy.

## GitHub Pages

Źródłem publikacji jest GitHub Actions z wymuszonym HTTPS dla gosiairobert.pl. Publikacja bezpośrednio z gałęzi omija przygotowanie plików. Jeśli Pages zwróci adres HTTP, workflow zachowuje domenę i ścieżkę, a do plików wpisuje adres HTTPS.

W Settings → Pages wybierz GitHub Actions. Po wypchnięciu gałęzi main lub ręcznym uruchomieniu publikacji workflow .github/workflows/pages.yml kopiuje wybrane katalogi zasobów i pięć publicznych plików. W kopii podmienia https://example.invalid/ na aktualny adres Pages i ustawia bazę strony 404, również dla zagnieżdżonych adresów. Po zmianie domeny ponów publikację. Na współdzielonej domenie github.io plik robots.txt w podkatalogu nie steruje robotami dla całej domeny.

Zachowujemy noindex dla prywatności pary. Jeśli strona ma się pojawiać w wyszukiwarkach, usuń tę dyrektywę w index.html po uzgodnieniu z parą.
