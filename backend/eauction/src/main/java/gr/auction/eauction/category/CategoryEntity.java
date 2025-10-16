package gr.auction.eauction.category;

import jakarta.persistence.*;
import lombok.Getter; import lombok.Setter;

@Entity
@Table(name = "categories")
@Getter @Setter
public class CategoryEntity {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Integer id;

    @Column(nullable = false, unique = true, length = 100)
    private String name;
}
