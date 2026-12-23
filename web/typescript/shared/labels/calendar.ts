// Built-in UI-text packs for the module's components. `config.locale` picks the
// default language (matched on the primary subtag: 'fr-BE' -> 'fr'; unknown ->
// English), and `config.labels.*` still overrides any individual key on top.
// Date, weekday and month names are NOT here — they come from Intl via the same
// locale. The label-set interfaces live here too so the shared layer has no
// dependency on any component.
//
// Translations are pragmatic industrial-UI register, not native-reviewed; per-key
// overrides exist precisely so deployments can correct or rebrand them.

import { primaryLang } from './common';

/** The calendar's overridable UI text — every user-visible built-in string. */
export interface CalLabels {
    // toolbar
    month: string; week: string; day: string; list: string;
    workWeek: string;             // view-switcher button: the week view showing only config.workDays (config.showWorkWeek)
    today: string;
    followNow: string;            // toolbar live-follow toggle ('Live')
    exportCsv: string;            // export button tooltip / accessible label
    exportIcs: string;            // .ics export button tooltip / accessible label
    previous: string; next: string;   // nav arrows (accessible labels)
    // grids, list, popovers
    allDayTime: string;           // the 'all-day' time-cell/gutter label
    statusTentative: string; statusCancelled: string; statusDone: string;   // hover-popover status badge
    noEvents: string;             // list / day-popover empty text (emptyMessage wins in the list)
    more: string;                 // month-cell overflow, '{n}' = hidden count
    showDayEvents: string;        // date-number tooltip (opens the day popover)
    newEventOn: string;           // accessible name of a create button (month day, week/day head) when it opens the editor, '{date}' = the full date
    previousMonth: string; nextMonth: string;   // mini-nav arrows (accessible labels)
    // empty-state badge tooltip (Calendar.emptyHint)
    emptyHintIntro: string;
    emptyHintCreate: string;
    emptyHintBind: string;
    // built-in editor
    newEvent: string; editEvent: string;
    thisEvent: string; allEvents: string;   // apply-to scope for a recurring occurrence
    title: string; eventTitle: string;      // field label / placeholder
    allDay: string;
    start: string; end: string;
    timesIn: string;              // timezone hint, '{tz}' = the configured zone
    invalidRange: string;         // save-blocking hint when the end is not after the start
    timeInGap: string;   // save-blocking hint when a DST gap skips a time: '{time}', '{date}', '{tz}'
    repeat: string; doesNotRepeat: string;
    daily: string; weekly: string; monthly: string; yearly: string;
    every: string;
    unitDays: string; unitWeeks: string; unitMonths: string; unitYears: string;
    ends: string; never: string; on: string; after: string; times: string;
    category: string; none: string; notes: string;
    location: string; link: string;   // editor field labels (link = the event's url); location also in the hover popover
    join: string;                 // the action that opens an event's link (popover + editor)
    free: string;                 // hover-popover note on an event with busy: false
    weekNumber: string;           // ISO week number in the week/day title and the month gutter tooltip, '{n}' = the number
    search: string;               // toolbar search box placeholder / accessible label (config.showSearch)
    noMatches: string;            // list / day-popover text when state.filter hid every event on their days
    calendar: string;             // editor field label + hover-popover key for the event's calendar (data.calendars)
    calendars: string;            // accessible name of the calendar list in the legend
    readOnly: string;             // marks a read-only calendar (legend item name, hover popover)
    calendarReadOnly: string;     // editor: Save is off because the event's or the chosen calendar turned read-only
    save: string; create: string; cancel: string; delete: string;
}

export const EN_CALENDAR_LABELS: CalLabels = {
    month: 'Month', week: 'Week', day: 'Day', list: 'List',
    today: 'Today',
    followNow: 'Live',
    exportCsv: 'Export events to CSV',
    exportIcs: 'Export events to iCalendar (.ics)',
    previous: 'Previous', next: 'Next',
    allDayTime: 'all-day',
    statusTentative: 'Tentative', statusCancelled: 'Cancelled', statusDone: 'Done',
    noEvents: 'No events',
    more: '+{n} more',
    showDayEvents: "Show this day's events",
    newEventOn: 'New event on {date}',
    previousMonth: 'Previous month', nextMonth: 'Next month',
    emptyHintIntro: 'This calendar shows the events in its data; switch Month / Week / Day / List in the toolbar.',
    emptyHintCreate: 'Add an event: in Week or Day view, drag over an empty time slot.',
    emptyHintBind: 'Events come from the data binding — enable "selectable" + "builtInEditor" to add them here.',
    newEvent: 'New event', editEvent: 'Edit event',
    thisEvent: 'This event', allEvents: 'All events',
    title: 'Title', eventTitle: 'Event title',
    allDay: 'All day',
    start: 'Start', end: 'End',
    timesIn: 'Times in {tz}',
    invalidRange: 'End must be after start',
    timeInGap: "{time} doesn't exist on {date} in {tz}: the clocks skip it",
    repeat: 'Repeat', doesNotRepeat: 'Does not repeat',
    daily: 'Daily', weekly: 'Weekly', monthly: 'Monthly', yearly: 'Yearly',
    every: 'Every',
    unitDays: 'day(s)', unitWeeks: 'week(s)', unitMonths: 'month(s)', unitYears: 'year(s)',
    ends: 'Ends', never: 'Never', on: 'On', after: 'After', times: 'times',
    category: 'Category', none: 'None', notes: 'Notes',
    location: 'Location', link: 'Link', join: 'Join', free: 'Free',
    weekNumber: 'Week {n}',
    search: 'Search',
    noMatches: 'No events match the search',
    calendar: 'Calendar', calendars: 'Calendars', readOnly: 'read-only', calendarReadOnly: 'This calendar is read-only',
    workWeek: 'Work week',
    save: 'Save', create: 'Create', cancel: 'Cancel', delete: 'Delete'
};

const CALENDAR_PACKS: { [lang: string]: CalLabels } = {
    fr: {
        month: 'Mois', week: 'Semaine', day: 'Jour', list: 'Liste',
        today: "Aujourd'hui",
        followNow: 'En direct',
        exportCsv: 'Exporter les événements en CSV',
        exportIcs: 'Exporter les événements en iCalendar (.ics)',
        previous: 'Précédent', next: 'Suivant',
        allDayTime: 'journée',
        statusTentative: 'Provisoire', statusCancelled: 'Annulé', statusDone: 'Terminé',
        noEvents: 'Aucun événement',
        more: '+{n} autres',
        showDayEvents: 'Voir les événements du jour',
        newEventOn: 'Nouvel événement le {date}',
        previousMonth: 'Mois précédent', nextMonth: 'Mois suivant',
        emptyHintIntro: "Ce calendrier affiche les événements de ses données ; changez de vue (Mois / Semaine / Jour / Liste) dans la barre d'outils.",
        emptyHintCreate: 'Ajouter un événement : en vue Semaine ou Jour, faites glisser sur un créneau vide.',
        emptyHintBind: 'Les événements proviennent de la liaison de données — activez « selectable » + « builtInEditor » pour les ajouter ici.',
        newEvent: 'Nouvel événement', editEvent: "Modifier l'événement",
        thisEvent: 'Cet événement', allEvents: 'Tous les événements',
        title: 'Titre', eventTitle: "Titre de l'événement",
        allDay: 'Toute la journée',
        start: 'Début', end: 'Fin',
        timesIn: 'Heures en {tz}',
        invalidRange: 'La fin doit être après le début',
        timeInGap: "{time} n'existe pas le {date} en {tz} : l'heure est avancée",
        repeat: 'Répéter', doesNotRepeat: 'Ne se répète pas',
        daily: 'Quotidien', weekly: 'Hebdomadaire', monthly: 'Mensuel', yearly: 'Annuel',
        every: 'Tous les',
        unitDays: 'jour(s)', unitWeeks: 'semaine(s)', unitMonths: 'mois', unitYears: 'an(s)',
        ends: 'Se termine', never: 'Jamais', on: 'Le', after: 'Après', times: 'fois',
        category: 'Catégorie', none: 'Aucune', notes: 'Notes',
        location: 'Lieu', link: 'Lien', join: 'Rejoindre', free: 'Libre',
        weekNumber: 'Semaine {n}',
        search: 'Rechercher',
        noMatches: 'Aucun événement ne correspond à la recherche',
        calendar: 'Calendrier', calendars: 'Calendriers', readOnly: 'lecture seule', calendarReadOnly: 'Ce calendrier est en lecture seule',
        workWeek: 'Semaine de travail',
        save: 'Enregistrer', create: 'Créer', cancel: 'Annuler', delete: 'Supprimer'
    },
    de: {
        month: 'Monat', week: 'Woche', day: 'Tag', list: 'Liste',
        today: 'Heute',
        followNow: 'Live',
        exportCsv: 'Ereignisse als CSV exportieren',
        exportIcs: 'Ereignisse als iCalendar (.ics) exportieren',
        previous: 'Zurück', next: 'Weiter',
        allDayTime: 'ganztägig',
        statusTentative: 'Vorläufig', statusCancelled: 'Abgesagt', statusDone: 'Erledigt',
        noEvents: 'Keine Ereignisse',
        more: '+{n} weitere',
        showDayEvents: 'Ereignisse dieses Tages anzeigen',
        newEventOn: 'Neues Ereignis am {date}',
        previousMonth: 'Vorheriger Monat', nextMonth: 'Nächster Monat',
        emptyHintIntro: 'Dieser Kalender zeigt die Ereignisse seiner Daten; wechseln Sie die Ansicht (Monat / Woche / Tag / Liste) in der Symbolleiste.',
        emptyHintCreate: 'Ereignis hinzufügen: in der Wochen- oder Tagesansicht über einen leeren Zeitraum ziehen.',
        emptyHintBind: 'Ereignisse kommen aus der Datenanbindung — aktivieren Sie „selectable“ + „builtInEditor“, um sie hier anzulegen.',
        newEvent: 'Neues Ereignis', editEvent: 'Ereignis bearbeiten',
        thisEvent: 'Dieses Ereignis', allEvents: 'Alle Ereignisse',
        title: 'Titel', eventTitle: 'Ereignistitel',
        allDay: 'Ganztägig',
        start: 'Beginn', end: 'Ende',
        timesIn: 'Zeiten in {tz}',
        invalidRange: 'Das Ende muss nach dem Beginn liegen',
        timeInGap: '{time} gibt es am {date} in {tz} nicht: die Uhr springt vor',
        repeat: 'Wiederholen', doesNotRepeat: 'Wiederholt sich nicht',
        daily: 'Täglich', weekly: 'Wöchentlich', monthly: 'Monatlich', yearly: 'Jährlich',
        every: 'Alle',
        unitDays: 'Tag(e)', unitWeeks: 'Woche(n)', unitMonths: 'Monat(e)', unitYears: 'Jahr(e)',
        ends: 'Endet', never: 'Nie', on: 'Am', after: 'Nach', times: 'Terminen',
        category: 'Kategorie', none: 'Keine', notes: 'Notizen',
        location: 'Ort', link: 'Link', join: 'Teilnehmen', free: 'Frei',
        weekNumber: 'KW {n}',
        search: 'Suchen',
        noMatches: 'Keine Termine entsprechen der Suche',
        calendar: 'Kalender', calendars: 'Kalender', readOnly: 'schreibgeschützt', calendarReadOnly: 'Dieser Kalender ist schreibgeschützt',
        workWeek: 'Arbeitswoche',
        save: 'Speichern', create: 'Erstellen', cancel: 'Abbrechen', delete: 'Löschen'
    },
    es: {
        month: 'Mes', week: 'Semana', day: 'Día', list: 'Lista',
        today: 'Hoy',
        followNow: 'En vivo',
        exportCsv: 'Exportar eventos a CSV',
        exportIcs: 'Exportar eventos a iCalendar (.ics)',
        previous: 'Anterior', next: 'Siguiente',
        allDayTime: 'todo el día',
        statusTentative: 'Provisional', statusCancelled: 'Cancelado', statusDone: 'Completado',
        noEvents: 'Sin eventos',
        more: '+{n} más',
        showDayEvents: 'Ver los eventos de este día',
        newEventOn: 'Nuevo evento el {date}',
        previousMonth: 'Mes anterior', nextMonth: 'Mes siguiente',
        emptyHintIntro: 'Este calendario muestra los eventos de sus datos; cambie de vista (Mes / Semana / Día / Lista) en la barra de herramientas.',
        emptyHintCreate: 'Añadir un evento: en la vista Semana o Día, arrastre sobre un intervalo vacío.',
        emptyHintBind: 'Los eventos provienen del enlace de datos — active «selectable» + «builtInEditor» para añadirlos aquí.',
        newEvent: 'Nuevo evento', editEvent: 'Editar evento',
        thisEvent: 'Este evento', allEvents: 'Todos los eventos',
        title: 'Título', eventTitle: 'Título del evento',
        allDay: 'Todo el día',
        start: 'Inicio', end: 'Fin',
        timesIn: 'Horas en {tz}',
        invalidRange: 'El fin debe ser posterior al inicio',
        timeInGap: '{time} no existe el {date} en {tz}: el reloj se adelanta',
        repeat: 'Repetir', doesNotRepeat: 'No se repite',
        daily: 'Diario', weekly: 'Semanal', monthly: 'Mensual', yearly: 'Anual',
        every: 'Cada',
        unitDays: 'día(s)', unitWeeks: 'semana(s)', unitMonths: 'mes(es)', unitYears: 'año(s)',
        ends: 'Termina', never: 'Nunca', on: 'El', after: 'Después de', times: 'veces',
        category: 'Categoría', none: 'Ninguna', notes: 'Notas',
        location: 'Ubicación', link: 'Enlace', join: 'Unirse', free: 'Libre',
        weekNumber: 'Semana {n}',
        search: 'Buscar',
        noMatches: 'Ningún evento coincide con la búsqueda',
        calendar: 'Calendario', calendars: 'Calendarios', readOnly: 'solo lectura', calendarReadOnly: 'Este calendario es de solo lectura',
        workWeek: 'Semana laboral',
        save: 'Guardar', create: 'Crear', cancel: 'Cancelar', delete: 'Eliminar'
    },
    nl: {
        month: 'Maand', week: 'Week', day: 'Dag', list: 'Lijst',
        today: 'Vandaag',
        followNow: 'Live',
        exportCsv: 'Evenementen exporteren als CSV',
        exportIcs: 'Evenementen exporteren als iCalendar (.ics)',
        previous: 'Vorige', next: 'Volgende',
        allDayTime: 'hele dag',
        statusTentative: 'Voorlopig', statusCancelled: 'Geannuleerd', statusDone: 'Afgerond',
        noEvents: 'Geen evenementen',
        more: '+{n} meer',
        showDayEvents: 'Toon de evenementen van deze dag',
        newEventOn: 'Nieuw evenement op {date}',
        previousMonth: 'Vorige maand', nextMonth: 'Volgende maand',
        emptyHintIntro: 'Deze kalender toont de evenementen uit zijn data; wissel van weergave (Maand / Week / Dag / Lijst) in de werkbalk.',
        emptyHintCreate: 'Evenement toevoegen: sleep in de Week- of Dagweergave over een leeg tijdvak.',
        emptyHintBind: 'Evenementen komen uit de databinding — zet "selectable" + "builtInEditor" aan om ze hier toe te voegen.',
        newEvent: 'Nieuw evenement', editEvent: 'Evenement bewerken',
        thisEvent: 'Dit evenement', allEvents: 'Alle evenementen',
        title: 'Titel', eventTitle: 'Titel van het evenement',
        allDay: 'Hele dag',
        start: 'Begin', end: 'Einde',
        timesIn: 'Tijden in {tz}',
        invalidRange: 'Het einde moet na het begin liggen',
        timeInGap: '{time} bestaat niet op {date} in {tz}: de klok springt vooruit',
        repeat: 'Herhalen', doesNotRepeat: 'Wordt niet herhaald',
        daily: 'Dagelijks', weekly: 'Wekelijks', monthly: 'Maandelijks', yearly: 'Jaarlijks',
        every: 'Elke',
        unitDays: 'dag(en)', unitWeeks: 'week/weken', unitMonths: 'maand(en)', unitYears: 'jaar/jaren',
        ends: 'Eindigt', never: 'Nooit', on: 'Op', after: 'Na', times: 'keer',
        category: 'Categorie', none: 'Geen', notes: 'Notities',
        location: 'Locatie', link: 'Link', join: 'Deelnemen', free: 'Vrij',
        weekNumber: 'Week {n}',
        search: 'Zoeken',
        noMatches: 'Geen afspraken gevonden voor deze zoekopdracht',
        calendar: 'Agenda', calendars: "Agenda's", readOnly: 'alleen-lezen', calendarReadOnly: 'Deze agenda is alleen-lezen',
        workWeek: 'Werkweek',
        save: 'Opslaan', create: 'Aanmaken', cancel: 'Annuleren', delete: 'Verwijderen'
    },
    it: {
        month: 'Mese', week: 'Settimana', day: 'Giorno', list: 'Elenco',
        today: 'Oggi',
        followNow: 'In diretta',
        exportCsv: 'Esporta eventi in CSV',
        exportIcs: 'Esporta eventi in iCalendar (.ics)',
        previous: 'Precedente', next: 'Successivo',
        allDayTime: 'tutto il giorno',
        statusTentative: 'Provvisorio', statusCancelled: 'Annullato', statusDone: 'Completato',
        noEvents: 'Nessun evento',
        more: '+{n} altri',
        showDayEvents: 'Mostra gli eventi di questo giorno',
        newEventOn: 'Nuovo evento il {date}',
        previousMonth: 'Mese precedente', nextMonth: 'Mese successivo',
        emptyHintIntro: 'Questo calendario mostra gli eventi dei suoi dati; cambia vista (Mese / Settimana / Giorno / Elenco) nella barra degli strumenti.',
        emptyHintCreate: 'Aggiungi un evento: nella vista Settimana o Giorno, trascina su una fascia oraria vuota.',
        emptyHintBind: 'Gli eventi provengono dal binding dei dati — attiva "selectable" + "builtInEditor" per aggiungerli qui.',
        newEvent: 'Nuovo evento', editEvent: 'Modifica evento',
        thisEvent: 'Questo evento', allEvents: 'Tutti gli eventi',
        title: 'Titolo', eventTitle: "Titolo dell'evento",
        allDay: 'Tutto il giorno',
        start: 'Inizio', end: 'Fine',
        timesIn: 'Orari in {tz}',
        invalidRange: "La fine deve essere successiva all'inizio",
        timeInGap: "{time} non esiste il {date} in {tz}: l'orologio va avanti",
        repeat: 'Ripeti', doesNotRepeat: 'Non si ripete',
        daily: 'Giornaliero', weekly: 'Settimanale', monthly: 'Mensile', yearly: 'Annuale',
        every: 'Ogni',
        unitDays: 'giorno/i', unitWeeks: 'settimana/e', unitMonths: 'mese/i', unitYears: 'anno/i',
        ends: 'Termina', never: 'Mai', on: 'Il', after: 'Dopo', times: 'volte',
        category: 'Categoria', none: 'Nessuna', notes: 'Note',
        location: 'Luogo', link: 'Link', join: 'Partecipa', free: 'Libero',
        weekNumber: 'Settimana {n}',
        search: 'Cerca',
        noMatches: 'Nessun evento corrisponde alla ricerca',
        calendar: 'Calendario', calendars: 'Calendari', readOnly: 'sola lettura', calendarReadOnly: 'Questo calendario è di sola lettura',
        workWeek: 'Settimana lavorativa',
        save: 'Salva', create: 'Crea', cancel: 'Annulla', delete: 'Elimina'
    },
    pt: {
        month: 'Mês', week: 'Semana', day: 'Dia', list: 'Lista',
        today: 'Hoje',
        followNow: 'Ao vivo',
        exportCsv: 'Exportar eventos para CSV',
        exportIcs: 'Exportar eventos para iCalendar (.ics)',
        previous: 'Anterior', next: 'Seguinte',
        allDayTime: 'dia inteiro',
        statusTentative: 'Provisório', statusCancelled: 'Cancelado', statusDone: 'Concluído',
        noEvents: 'Sem eventos',
        more: '+{n} mais',
        showDayEvents: 'Mostrar os eventos deste dia',
        newEventOn: 'Novo evento em {date}',
        previousMonth: 'Mês anterior', nextMonth: 'Mês seguinte',
        emptyHintIntro: 'Este calendário mostra os eventos dos seus dados; mude de vista (Mês / Semana / Dia / Lista) na barra de ferramentas.',
        emptyHintCreate: 'Adicionar um evento: na vista Semana ou Dia, arraste sobre um intervalo vazio.',
        emptyHintBind: 'Os eventos vêm da ligação de dados — ative "selectable" + "builtInEditor" para os adicionar aqui.',
        newEvent: 'Novo evento', editEvent: 'Editar evento',
        thisEvent: 'Este evento', allEvents: 'Todos os eventos',
        title: 'Título', eventTitle: 'Título do evento',
        allDay: 'Dia inteiro',
        start: 'Início', end: 'Fim',
        timesIn: 'Horas em {tz}',
        invalidRange: 'O fim deve ser posterior ao início',
        timeInGap: '{time} não existe em {date} em {tz}: o relógio adianta',
        repeat: 'Repetir', doesNotRepeat: 'Não se repete',
        daily: 'Diário', weekly: 'Semanal', monthly: 'Mensal', yearly: 'Anual',
        every: 'A cada',
        unitDays: 'dia(s)', unitWeeks: 'semana(s)', unitMonths: 'mês/meses', unitYears: 'ano(s)',
        ends: 'Termina', never: 'Nunca', on: 'Em', after: 'Após', times: 'vezes',
        category: 'Categoria', none: 'Nenhuma', notes: 'Notas',
        location: 'Local', link: 'Link', join: 'Participar', free: 'Livre',
        weekNumber: 'Semana {n}',
        search: 'Pesquisar',
        noMatches: 'Nenhum evento corresponde à pesquisa',
        calendar: 'Calendário', calendars: 'Calendários', readOnly: 'somente leitura', calendarReadOnly: 'Este calendário é somente leitura',
        workWeek: 'Semana de trabalho',
        save: 'Salvar', create: 'Criar', cancel: 'Cancelar', delete: 'Excluir'
    }
};

/** The calendar's default label set for a locale (English when not bundled). */
export function calendarLabelBase(locale: string): CalLabels {
    return CALENDAR_PACKS[primaryLang(locale)] || EN_CALENDAR_LABELS;
}
