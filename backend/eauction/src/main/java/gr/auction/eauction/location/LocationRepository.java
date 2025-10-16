package gr.auction.eauction.location;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.Optional;

public interface LocationRepository extends JpaRepository<LocationEntity, Integer> {
  Optional<LocationEntity> findFirstByCountryAndCityAndAddressAndLatitudeIsNullAndLongitudeIsNull(
      String country, String city, String address);
}
