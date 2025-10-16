package gr.auction.eauction.auctions.entity;

import gr.auction.eauction.user.UserEntity;
import gr.auction.eauction.category.CategoryEntity;
import gr.auction.eauction.location.LocationEntity;
import jakarta.persistence.*;
import lombok.Getter; import lombok.Setter;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.Set;

@Entity
@Table(name = "auctions")
@Getter @Setter
public class AuctionEntity {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Integer id;

    @Column(name = "external_item_id", unique = true)
    private String externalItemId; // optional (for import from XML)

    
    @Column(nullable = false, length = 255)
    private String title;

    @Lob
    @Column(columnDefinition = "MEDIUMTEXT")
    private String description;

    @Column(name = "current_price", nullable = false)
    private BigDecimal currentPrice;

    @Column(name = "buy_price")
    private BigDecimal buyPrice; // nullable

    @Column(name = "first_bid", nullable = false)
    private BigDecimal firstBid;

    @Column(name = "number_of_bids", nullable = false)
    private Integer numberOfBids;

    @Column(nullable = false)
    private Instant  started;

    @Column(nullable = false)
    private Instant  ends;

    public Instant getStarted() { return started; }
    public void setStarted(Instant started) { this.started = started; }
    public Instant getEnds() { return ends; }
    public void setEnds(Instant ends) { this.ends = ends; }

    @ManyToOne(optional = false, fetch = FetchType.LAZY)
    @JoinColumn(name = "seller_id", nullable = false)
    private UserEntity seller;

    @ManyToOne(fetch = FetchType.LAZY, optional = true)
    @JoinColumn(name = "location_id") // Must match 1:1 with column name in DB
    private LocationEntity location;

    public LocationEntity getLocation() { return location; }
    public void setLocation(LocationEntity location) { this.location = location; }

    @ManyToMany
    @JoinTable(
        name = "auction_categories",
        joinColumns = @JoinColumn(name = "auction_id"),
        inverseJoinColumns = @JoinColumn(name = "category_id")
    )
    private Set<CategoryEntity> categories = new HashSet<>();

    @OneToMany(mappedBy = "auction", cascade = CascadeType.ALL, orphanRemoval = true)
    private Set<AuctionImageEntity> images = new LinkedHashSet<>();

    public Set<AuctionImageEntity> getImages() { return images; }

    public void addImage(AuctionImageEntity img) {
        images.add(img);
        img.setAuction(this);
    }

    public void removeImage(AuctionImageEntity img) {
        images.remove(img);
        img.setAuction(null);
    }
}
