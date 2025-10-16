package gr.auction.eauction.location;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;
import java.math.BigDecimal;

// Location entity
@Entity @Table(name = "locations")
@Getter @Setter
public class LocationEntity {
  @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
  private Integer id;

  @Column(nullable = false, length = 100)
  private String country;

  @Column(nullable = false, length = 100)
  private String city;

  @Column(nullable = false, columnDefinition = "TEXT")
  private String address;

  @Column(precision = 9, scale = 6)   // DECIMAL(9,6)
  private BigDecimal latitude;

  @Column(precision = 9, scale = 6)   // DECIMAL(9,6)
  private BigDecimal longitude;
}
