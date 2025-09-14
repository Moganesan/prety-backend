import { Injectable } from '@nestjs/common';
import axios from 'axios';

@Injectable()
export class GeoLocationService {
  async getGeoLocation(ip: string) {
    try {
      const { data } = await axios.get(`https://ipwho.is/${ip}`);
      return {
        ip: data.ip,
        country: data.country,
      };
    } catch (error) {
      console.error('Error fetching geolocation:', error);
      return null;
    }
  }
}
