/**
 * Shared EventSpark data access for the admin pages.
 *
 * The app keeps everything in localStorage:
 *   eventspark_events  - events submitted from the organizer portal
 *   eventspark_rsvps   - RSVPs keyed by event (slug, or "id:<id>" for submitted events)
 *   eventspark_tickets - every issued ticket, matched to a guest by event + name
 *
 * Built-in events are part of the app, not storage, so they live here too.
 * Load this with a plain <script src="store.js"></script> before page scripts.
 */
(function (global) {
    'use strict';

    var KEYS = Object.freeze({
        events: 'eventspark_events',
        eventOverrides: 'eventspark_event_overrides',
        rsvps: 'eventspark_rsvps',
        tickets: 'eventspark_tickets'
    });

    var BUILTIN_EVENTS = Object.freeze([
        {
            id: 'summer-festival',
            title: 'Summer Festival',
            date: '2027-02-20',
            time: '12:00 PM – 10:00 PM',
            location: 'Kenyatta International Conference Centre',
            price: 2500,
            category: 'Festival',
            description: 'A full day of sound, sun and street food. Three stages, twenty food vendors and a rooftop afterparty.'
        },
        {
            id: 'tech-talk',
            title: 'Tech Talk',
            date: '2027-01-22',
            time: '9:00 AM – 5:00 PM',
            location: 'Nairobi National Museum',
            price: 1500,
            category: 'Tech',
            description: 'A full-day gathering for founders, builders and the terminally curious. Talks, demos and the hallway conversations.'
        },
        {
            id: 'wellness-day',
            title: 'Wellness Day',
            date: '2027-03-13',
            time: '8:00 AM – 4:00 PM',
            location: 'Giraffe Park',
            price: 1000,
            category: 'Wellness',
            description: 'Guided yoga, sound baths, long-table brunch and space to do absolutely nothing. Bring a mat and no agenda.'
        }
    ]);

    var EDITABLE_FIELDS = Object.freeze([
        'title', 'date', 'time', 'location', 'price', 'category', 'description'
    ]);

    /**
     * Read one JSON value from localStorage without ever throwing.
     * @param {string} key storage key.
     * @param {*} fallback value returned when missing or malformed.
     * @returns {*} the parsed value.
     */
    function readJson(key, fallback) {
        try {
            if (!global.localStorage) return fallback;
            var raw = global.localStorage.getItem(key);
            if (!raw) return fallback;
            var parsed = JSON.parse(raw);
            return parsed == null ? fallback : parsed;
        } catch (error) {
            return fallback;
        }
    }

    /**
     * Write one JSON value to localStorage without throwing.
     * @param {string} key storage key.
     * @param {*} value value to serialize.
     * @returns {boolean} whether the write succeeded.
     */
    function writeJson(key, value) {
        try {
            if (!global.localStorage) return false;
            global.localStorage.setItem(key, JSON.stringify(value));
            return true;
        } catch (error) {
            return false;
        }
    }

    /**
     * Coerce a guest count to a usable non-negative integer.
     * @param {*} value raw value.
     * @returns {number} the count.
     */
    function toCount(value) {
        var n = Number(value);
        return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
    }

    /**
     * Build the URL-safe slug used by event links and RSVP keys.
     * @param {*} value raw text.
     * @returns {string} the slug.
     */
    function slugify(value) {
        return String(value == null ? '' : value)
            .toLowerCase()
            .trim()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-+|-+$/g, '');
    }

    /**
     * Normalize a ticket status to "valid" | "checked-in" | "void".
     * @param {*} status raw status.
     * @returns {string} the normalized status.
     */
    function normalizeStatus(status) {
        var s = String(status || 'valid').trim().toLowerCase().replace(/\s+/g, '-');
        if (s === 'checked-in' || s === 'checkedin' || s === 'checked_in') return 'checked-in';
        if (s === 'void' || s === 'voided') return 'void';
        return 'valid';
    }

    /**
     * The events that ship with the app.
     * @returns {Array<Object>} detached built-in event records.
     */
    function builtinEvents() {
        return BUILTIN_EVENTS.map(function (event) {
            return {
                id: event.id,
                title: event.title,
                date: event.date,
                time: event.time,
                location: event.location,
                price: event.price,
                category: event.category,
                description: event.description,
                builtin: true
            };
        });
    }

    /**
     * Editable overrides applied to built-in events.
     * @returns {Object} map of event id to partial event fields.
     */
    function eventOverrides() {
        var data = readJson(KEYS.eventOverrides, {});
        if (!data || typeof data !== 'object' || Array.isArray(data)) return {};
        return data;
    }

    /**
     * Apply stored edits to a built-in event.
     * @param {Object} event built-in event.
     * @returns {Object} the merged event.
     */
    function withOverride(event) {
        var override = eventOverrides()[String(event.id)];
        if (!override || typeof override !== 'object') return event;
        var merged = {};
        Object.keys(event).forEach(function (key) { merged[key] = event[key]; });
        EDITABLE_FIELDS.forEach(function (field) {
            if (Object.prototype.hasOwnProperty.call(override, field)) {
                merged[field] = override[field];
            }
        });
        return merged;
    }

    /**
     * Events submitted from the organizer portal.
     * @returns {Array<Object>} normalized submitted events.
     */
    function userEvents() {
        var data = readJson(KEYS.events, []);
        if (!Array.isArray(data)) return [];
        return data
            .filter(function (event) {
                return event && typeof event === 'object' && event.id != null;
            })
            .map(function (event) {
                return {
                    id: event.id,
                    title: event.title || 'Untitled event',
                    date: event.date || '',
                    time: event.time || '',
                    location: event.location || '',
                    price: toCount(event.price),
                    category: event.category || 'Other',
                    description: event.description || '',
                    builtin: false
                };
            });
    }

    /**
     * Every event the app knows about: edited built-ins first, then submitted.
     * @returns {Array<Object>} the event list.
     */
    function listEvents() {
        return builtinEvents().map(withOverride).concat(userEvents());
    }

    /**
     * Find one event by id, slug, or title slug.
     * @param {*} id event id from the URL.
     * @returns {Object|null} the event, or null when nothing matches.
     */
    function getEvent(id) {
        var key = String(id == null ? '' : id).trim();
        if (!key) return null;

        var events = listEvents();
        var direct = events.find(function (event) {
            return String(event.id) === key;
        });
        if (direct) return direct;

        var slug = slugify(key);
        if (!slug) return null;
        return events.find(function (event) {
            return slugify(event.title) === slug;
        }) || null;
    }

    /**
     * The localStorage keys an event's RSVPs may be stored under.
     * @param {Object} event the event.
     * @returns {Array<string>} candidate keys, most specific first.
     */
    function rsvpKeysFor(event) {
        var keys = [];
        function add(key) {
            var value = String(key == null ? '' : key);
            if (value && keys.indexOf(value) === -1) keys.push(value);
        }
        if (!event) return keys;
        if (event.builtin) {
            add(event.id);
        } else {
            add('id:' + event.id);
            add(event.id);
        }
        add(slugify(event.title));
        return keys;
    }

    /**
     * RSVP records for one event.
     * @param {Object} event the event.
     * @returns {Array<Object>} normalized guest records.
     */
    function guestsForEvent(event) {
        if (!event) return [];
        var all = readJson(KEYS.rsvps, {});
        if (!all || typeof all !== 'object' || Array.isArray(all)) return [];

        var list = [];
        rsvpKeysFor(event).some(function (key) {
            if (Array.isArray(all[key]) && all[key].length > 0) {
                list = all[key];
                return true;
            }
            return false;
        });

        return list
            .filter(function (rsvp) {
                return rsvp && typeof rsvp === 'object';
            })
            .map(function (rsvp, index) {
                return {
                    index: index,
                    name: rsvp.name || 'Unknown guest',
                    email: rsvp.email || '',
                    status: rsvp.status || 'Attending',
                    plusOnes: toCount(rsvp.guests)
                };
            });
    }

    /**
     * Tickets issued for one event.
     * @param {Object} event the event.
     * @returns {Array<Object>} the event's tickets.
     */
    function ticketsForEvent(event) {
        if (!event) return [];
        var tickets = readJson(KEYS.tickets, []);
        if (!Array.isArray(tickets)) return [];
        var eventId = String(event.id);
        return tickets.filter(function (ticket) {
            return ticket && String(ticket.eventId) === eventId;
        });
    }

    /**
     * Find a guest's ticket by event and guest name.
     * @param {Object} event the event.
     * @param {Object} guest the guest row.
     * @returns {Object|null} the matching ticket, or null.
     */
    function findTicketForGuest(event, guest) {
        var name = String(guest && guest.name ? guest.name : '').trim().toLowerCase();
        if (!name) return null;
        return ticketsForEvent(event).find(function (ticket) {
            return String(ticket.guestName || '').trim().toLowerCase() === name
                && String(ticket.ticketId || '').trim() !== '';
        }) || null;
    }

    /**
     * How many people are expected at one event (RSVPs plus their extra guests).
     * @param {Object} event the event.
     * @returns {number} the head count.
     */
    function guestCountForEvent(event) {
        return guestsForEvent(event).reduce(function (sum, guest) {
            return sum + 1 + guest.plusOnes;
        }, 0);
    }

    /**
     * Rows for the guest table: RSVP details plus the guest's ticket.
     * @param {Object} event the event.
     * @returns {Array<Object>} one row per guest.
     */
    function guestRowsForEvent(event) {
        return guestsForEvent(event).map(function (guest) {
            var ticket = findTicketForGuest(event, guest);
            return {
                name: guest.name,
                email: guest.email,
                rsvpStatus: guest.status,
                ticketId: ticket ? String(ticket.ticketId) : '',
                ticketStatus: ticket ? normalizeStatus(ticket.status) : null
            };
        });
    }

    /**
     * Update an event from the admin editor.
     * Built-in events keep their base record and store an editable override;
     * organizer-submitted events are updated in their own storage array.
     * @param {*} id event id.
     * @param {Object} patch fields to update.
     * @returns {{ok: boolean, error?: string, event?: Object}} result.
     */
    function updateEvent(id, patch) {
        var event = listEvents().find(function (item) {
            return String(item.id) === String(id);
        });
        if (!event) return { ok: false, error: 'That event no longer exists.' };
        if (!patch || typeof patch !== 'object') return { ok: false, error: 'No changes supplied.' };

        var clean = {};
        EDITABLE_FIELDS.forEach(function (field) {
            if (!Object.prototype.hasOwnProperty.call(patch, field)) return;
            if (field === 'price') {
                var price = Number(patch.price);
                if (!Number.isFinite(price) || price < 0) return;
                clean.price = Math.round(price);
            } else {
                clean[field] = String(patch[field] == null ? '' : patch[field]).trim();
            }
        });

        if (Object.prototype.hasOwnProperty.call(clean, 'title') && !clean.title) {
            return { ok: false, error: 'Event title is required.' };
        }
        if (Object.prototype.hasOwnProperty.call(clean, 'date') &&
            !/^\d{4}-\d{2}-\d{2}$/.test(clean.date)) {
            return { ok: false, error: 'Choose a valid event date.' };
        }
        if (Object.prototype.hasOwnProperty.call(clean, 'location') && !clean.location) {
            return { ok: false, error: 'Event location is required.' };
        }

        if (event.builtin) {
            var overrides = eventOverrides();
            var existing = overrides[String(event.id)] && typeof overrides[String(event.id)] === 'object'
                ? overrides[String(event.id)]
                : {};
            overrides[String(event.id)] = Object.assign({}, existing, clean);
            if (!writeJson(KEYS.eventOverrides, overrides)) {
                return { ok: false, error: 'Could not save changes in this browser.' };
            }
            return { ok: true, event: getEvent(event.id) };
        }

        var stored = readJson(KEYS.events, []);
        if (!Array.isArray(stored)) stored = [];
        var changed = false;
        stored = stored.map(function (item) {
            if (!item || String(item.id) !== String(event.id)) return item;
            changed = true;
            return Object.assign({}, item, clean);
        });
        if (!changed) return { ok: false, error: 'That event no longer exists.' };
        if (!writeJson(KEYS.events, stored)) {
            return { ok: false, error: 'Could not save changes in this browser.' };
        }
        return { ok: true, event: getEvent(event.id) };
    }

    /**
     * A compact snapshot of editable events for the mobile app build.
     * @returns {Array<Object>} event fields used by the app.
     */
    function appEvents() {
        return listEvents().map(function (event) {
            return {
                id: event.id,
                title: event.title,
                date: event.date,
                time: event.time || '',
                location: event.location,
                price: event.price,
                category: event.category || 'Other',
                description: event.description || ''
            };
        });
    }

    /**
     * Dashboard totals, calculated from storage on every call.
     * @returns {{events: number, guests: number, checkedIn: number}} the totals.
     */
    function getStats() {
        var all = readJson(KEYS.rsvps, {});
        var guests = 0;
        if (all && typeof all === 'object' && !Array.isArray(all)) {
            Object.keys(all).forEach(function (key) {
                var list = all[key];
                if (!Array.isArray(list)) return;
                list.forEach(function (rsvp) {
                    if (!rsvp || typeof rsvp !== 'object') return;
                    guests += 1 + toCount(rsvp.guests);
                });
            });
        }

        var tickets = readJson(KEYS.tickets, []);
        var checkedIn = Array.isArray(tickets)
            ? tickets.filter(function (ticket) {
                return ticket && normalizeStatus(ticket.status) === 'checked-in';
            }).length
            : 0;

        return {
            events: BUILTIN_EVENTS.length + userEvents().length,
            guests: guests,
            checkedIn: checkedIn
        };
    }

    global.EventSparkStore = Object.freeze({
        KEYS: KEYS,
        builtinEvents: builtinEvents,
        userEvents: userEvents,
        listEvents: listEvents,
        getEvent: getEvent,
        updateEvent: updateEvent,
        appEvents: appEvents,
        rsvpKeysFor: rsvpKeysFor,
        guestsForEvent: guestsForEvent,
        guestCountForEvent: guestCountForEvent,
        ticketsForEvent: ticketsForEvent,
        findTicketForGuest: findTicketForGuest,
        guestRowsForEvent: guestRowsForEvent,
        getStats: getStats,
        normalizeStatus: normalizeStatus,
        slugify: slugify
    });
})(window);
