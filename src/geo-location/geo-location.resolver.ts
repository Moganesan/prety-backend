import { Resolver, Query, Args } from '@nestjs/graphql';
import { GeoLocationService } from './geo-location.service';
import { GeoLocation } from './entities/geo-location.entity';

@Resolver(() => GeoLocation)
export class GeoLocationResolver {
  constructor(private readonly geoLocationService: GeoLocationService) {}

  @Query(() => GeoLocation, { nullable: true })
  async getLocation(@Args('ip', { type: () => String }) ip: string) {
    // Fetch geo data using the extracted IP
    const geoData = await this.geoLocationService.getGeoLocation(ip);
    return geoData;
  }
}
