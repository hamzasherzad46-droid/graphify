import type { PlaceDto, VenueDto } from '@undo/shared';
import type { PlacesProvider, VenueVibe } from '../src/places/provider';
import { PlacesUnavailableError } from '../src/places/provider';
import type { EventListing, EventsProvider, EventsWhere } from '../src/irl/ticketmaster';

/** A stand-in for OpenStreetMap: fixed answers, and a record of every question. */
export class FakePlaces implements PlacesProvider {
  readonly search = true;
  readonly venues = true;
  readonly searches: Array<{ query: string; countryCode: string | null }> = [];
  readonly venueRequests: Array<{ lat: number; lng: number; vibe: VenueVibe }> = [];
  /** Make the next venue searches fail, as if the service were down. */
  failVenues = 0;
  areas: PlaceDto[] = [{ label: 'Shoreditch, London Borough of Hackney, London', lat: 51.5262, lng: -0.0779 }];

  async searchAreas(query: string, countryCode: string | null): Promise<PlaceDto[]> {
    this.searches.push({ query, countryCode });
    return this.areas;
  }

  async venuesNear(lat: number, lng: number, vibe: VenueVibe): Promise<VenueDto[]> {
    this.venueRequests.push({ lat, lng, vibe });
    if (this.failVenues > 0) {
      this.failVenues -= 1;
      throw new PlacesUnavailableError('down');
    }
    return [
      {
        name: `Test ${vibe} place`,
        kind: vibe === 'walk' ? 'Park' : 'Café',
        lat,
        lng,
        address: '1 Test Street',
        mapUrl: 'https://www.openstreetmap.org/node/1',
      },
    ];
  }
}

/** A stand-in for Ticketmaster. */
export class FakeEvents implements EventsProvider {
  readonly provider = 'ticketmaster' as const;
  readonly searches: EventsWhere[] = [];
  events: EventListing[] = [
    {
      id: 'Z7r9jZ1A7abc',
      name: 'Test Night',
      url: 'https://www.ticketmaster.co.uk/event/Z7r9jZ1A7abc',
      imageUrl: 'https://s1.ticketm.net/dam/test.jpg',
      localDate: '2099-01-10',
      localTime: '22:00',
      venue: 'Test Club',
      city: 'London',
      distanceKm: 1.2,
      genre: 'Dance/Electronic',
    },
  ];

  async search(where: EventsWhere): Promise<EventListing[]> {
    this.searches.push(where);
    return this.events;
  }

  async byId(id: string): Promise<EventListing | null> {
    return this.events.find((e) => e.id === id) ?? null;
  }
}
