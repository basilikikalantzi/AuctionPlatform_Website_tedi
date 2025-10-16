package gr.auction.eauction.auctions.entity;

import jakarta.persistence.*;
import java.time.Instant;

@Entity
@Table(name = "auction_images")
public class AuctionImageEntity {

    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Integer id;

    @ManyToOne(optional = false, fetch = FetchType.LAZY)
    @JoinColumn(name = "auction_id")
    private AuctionEntity auction;

    @Column(nullable = false, length = 255)
    private String filename; // original filename uploaded by user, not the path on server

    @Column(nullable = false, length = 100)
    private String contentType; // "image/jpeg", "image/png"...

    @Column(nullable = false)
    private long size;

    @Column(nullable = false)
    private Instant createdAt = Instant.now();

    // getters/setters
    public Integer getId() { return id; }
    public AuctionEntity getAuction() { return auction; }
    public void setAuction(AuctionEntity auction) { this.auction = auction; }
    public String getFilename() { return filename; }
    public void setFilename(String filename) { this.filename = filename; }
    public String getContentType() { return contentType; }
    public void setContentType(String contentType) { this.contentType = contentType; }
    public long getSize() { return size; }
    public void setSize(long size) { this.size = size; }
    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
}
