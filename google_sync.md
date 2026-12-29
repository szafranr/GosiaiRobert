# Podłączenie przestrzeni Google Drive (5 TB) do aplikacji Zdjęcia Google

Ten dokument opisuje, jak powiązać pliki zebrane od gości w katalogu `Wesele Gosi i Roberta – Zdjęcia gości` na Dysku Google z aplikacją **Zdjęcia Google** (*Google Photos*).

## 1. Wspólna pula miejsca (5 TB)

Dysk Google (`drive.google.com`), Zdjęcia Google (`photos.google.com`) oraz Gmail na tym samym koncie Google **współdzielą jedną pulę 5 TB**.

- Wystarczy zalogować się w aplikacji **Zdjęcia Google** na telefonie (iOS / Android) lub w przeglądarce pod adresem https://photos.google.com na **to samo konto Google**, na którym działa zbiórka. Całe 5 TB jest tam od razu dostępne dla zdjęć i filmów w oryginalnej jakości.
- **Konta Google Workspace (firmowe/organizacyjne):** jeśli po wejściu na `photos.google.com` pojawi się komunikat o wyłączonej usłudze, należy ją włączyć w konsoli `admin.google.com` → **Aplikacje → Dodatkowe usługi Google → Zdjęcia Google**.

---

## 2. Przeniesienie zdjęć gości z Dysku do Zdjęć Google

Google rozdzielił biblioteki Dysku Google i Zdjęć Google (wyłączył także dawną synchronizację zdjęć w programie *Dysk Google na komputer*). Pliki wrzucane przez gości na Dysk nie pojawiają się więc automatycznie na osi czasu w Zdjęciach Google — trzeba je zaimportować jednym z poniższych sposobów.

### Sposób A: Bezpośredni import w chmurze (bez pobierania na komputer)

Najwygodniejszy przy mniejszej liczbie podfolderów:

1. Otwórz na komputerze https://photos.google.com (na koncie 5 TB).
2. W prawym górnym rogu kliknij **`+` (Dodaj / Utwórz) → Dysk Google**.
3. Wybierz **Mój dysk → Wesele Gosi i Roberta – Zdjęcia gości**, otwórz podfolder gościa lub sesji, zaznacz wszystkie pliki (`Ctrl + A`) i kliknij **Prześlij**.
4. Po zakończeniu importu kliknij komunikat **Dodaj do albumu** — możesz zebrać wszystko w jednym albumie weselnym albo utworzyć osobne albumy. Zdjęcia i filmy pojawią się od razu w aplikacji mobilnej Zdjęcia Google i na TV (z wyszukiwaniem twarzy oraz osi czasu).

### Sposób B: Hurtowy import wszystkich podfolderów naraz

W oknie wyboru z punktu A do podfolderów wchodzi się pojedynczo. Przy kilkudziesięciu sesjach gości szybciej zadziała import całego drzewa folderów:

1. Zainstaluj **Dysk Google na komputer** (*Google Drive for desktop*), kliknij prawym przyciskiem na folder `Wesele Gosi i Roberta – Zdjęcia gości` i wybierz **Dostępne offline** (pobierze strukturę podfolderów na dysk komputera).
2. Otwórz https://photos.google.com w przeglądarce **Chrome** lub **Edge**, kliknij **`+` → Twórz kopię zapasową folderów** (*Back up folders*) i wskaż ten folder główny. Przeglądarka automatycznie przejdzie po wszystkich podfolderach i wgra zdjęcia oraz filmy do Zdjęć Google.

> **Uwaga o miejscu:** zaimportowane pliki tworzą w Zdjęciach Google niezależną kopię (zajmują miejsce osobno od oryginałów na Dysku). Przy puli 5 TB nawet kilkadziesiąt GB wideo z wesela stanowi niewielki ułamek dostępnej przestrzeni.

### Sposób C: Automat zamieniający podfoldery w podpisane Albumy (API)

Jeśli po weselu potrzebne będzie zachowanie informacji o autorze/sesji przy każdym zdjęciu bez ręcznego klikania, można użyć skryptu korzystającego z oficjalnego uprawnienia `photoslibrary.appendonly` (Google Photos Library API), który dla każdego podfolderu z Dysku automatycznie utworzy album lub dopisze podpis gościa w opisie pliku.
