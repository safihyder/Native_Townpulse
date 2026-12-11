jest.mock('@react-native-community/geolocation', () => ({
  __esModule: true,
  default: {
    getCurrentPosition: jest.fn(),
    watchPosition: jest.fn(),
    clearWatch: jest.fn(),
  },
}));

import { reverseGeocodeDetails } from '../src/services/locationService';

describe('reverseGeocodeDetails', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  test('includes street-level and locality details in the resolved address', async () => {
    jest.spyOn(globalThis, 'fetch').mockResolvedValue({
      json: async () => ({
        address: {
          house_number: '12',
          road: 'Main Road',
          neighbourhood: 'Central',
          suburb: 'Test Nagar',
          city: 'Example City',
          state: 'Bihar',
          postcode: '123456',
        },
      }),
    } as Response);

    await expect(reverseGeocodeDetails({ latitude: 25, longitude: 85 })).resolves.toEqual({
      fullAddress: '12 Main Road, Central, Test Nagar, Example City, Bihar, 123456',
      street: '12 Main Road, Central, Test Nagar',
      city: 'Example City',
      state: 'Bihar',
      postcode: '123456',
    });
  });
});
