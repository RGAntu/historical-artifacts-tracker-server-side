require("dotenv").config();
const express = require("express");
const cors = require("cors");
const app = express();
const port = process.env.PORT || 3000;
const { MongoClient, ServerApiVersion, ObjectId } = require("mongodb");

// Middleware
app.use(cors());
app.use(express.json());

const uri = `mongodb+srv://${process.env.DB_USER}:${process.env.DB_PASS}@cluster0.m3lhrmy.mongodb.net/?retryWrites=true&w=majority&appName=Cluster0`;

// Create a MongoClient with a MongoClientOptions object to set the Stable API version
const client = new MongoClient(uri, {
  serverApi: {
    version: ServerApiVersion.v1,
    strict: true,
    deprecationErrors: true,
  },
});

async function run() {
  try {
    // Connect the client to the server	(optional starting in v4.7)
    await client.connect();

    const historicalArtifactsCollection = client
      .db("historicalArtifactsTracker")
      .collection("artifacts");

    // Get all artifacts
    app.get("/artifacts", async (req, res) => {
      const result = await historicalArtifactsCollection.find().toArray();
      res.send(result);
    });

    // Get featured artifacts (top 6 by likes)
    app.get("/artifacts/featured", async (req, res) => {
      const result = await historicalArtifactsCollection
        .find()
        .sort({ likes: -1 })
        .limit(6)
        .toArray();
      res.send(result);
    });

    // Search artifacts by name
    app.get("/artifacts/search", async (req, res) => {
      const search = req.query.name;

      try {
        const query = search ? { name: { $regex: search, $options: "i" } } : {};

        const results = await historicalArtifactsCollection
          .find(query)
          .toArray();
        res.send(results);
      } catch (error) {
        console.error("Search error:", error);
        res.status(500).send({ error: "Failed to search artifacts" });
      }
    });

    // Get single artifact by ID
    app.get("/artifacts/:id", async (req, res) => {
      const id = req.params.id;
      try {
        const artifact = await historicalArtifactsCollection.findOne({
          _id: new ObjectId(id),
        });
        res.send(artifact);
      } catch (error) {
        res.status(500).send({ error: "Artifact not found" });
      }
    });

    // Get artifacts by user email
    app.get("/my-artifacts", async (req, res) => {
      const email = req.query.email;
      const result = await historicalArtifactsCollection
        .find({ contributorEmail: email })
        .toArray();
      res.send(result);
    });

    // POST: Add a new artifact
    app.post("/artifacts", async (req, res) => {
      const artifact = req.body;

      // Add initial values
      artifact.likes = 0;
      artifact.isLiked = [];
      artifact.dateAdded = new Date().toISOString().split("T")[0];

      try {
        const result = await historicalArtifactsCollection.insertOne(artifact);
        res.send({ success: true, insertedId: result.insertedId });
      } catch (error) {
        console.error("Failed to add artifact:", error);
        res
          .status(500)
          .send({ success: false, message: "Failed to add artifact." });
      }
    });

    // Update artifact by ID
    app.put("/artifacts/:id", async (req, res) => {
      const id = req.params.id;
      const updateData = req.body;
      const filter = { _id: new ObjectId(id) };
      const updateDoc = {
        $set: {
          name: updateData.name,
          imageUrl: updateData.imageUrl,
          type: updateData.type,
          historicalContext: updateData.historicalContext,
          createdAt: updateData.createdAt,
          discoveredAt: updateData.discoveredAt,
          discoveredBy: updateData.discoveredBy,
          location: updateData.location,
        },
      };
      const result = await historicalArtifactsCollection.updateOne(
        filter,
        updateDoc
      );
      res.send(result);
    });

    // PATCH: Like artifact
    app.patch("/artifacts/:id/like", async (req, res) => {
      const { id } = req.params;
      const { email } = req.body;

      if (!email) {
        return res.status(400).send({ error: "Email is required" });
      }

      try {
        const filter = { _id: new ObjectId(id), likedBy: { $ne: email } };
        const update = {
          $inc: { likes: 1 },
          $addToSet: { likedBy: email }, // Ensure unique entries
        };

        const result = await historicalArtifactsCollection.updateOne(
          filter,
          update
        );

        if (result.modifiedCount > 0) {
          res.send({ success: true, message: "Artifact liked." });
        } else {
          res.send({ success: false, message: "Already liked or not found." });
        }
      } catch (err) {
        console.error("Error liking artifact:", err);
        res.status(500).send({ error: "Internal Server Error" });
      }
    });

    // Delete artifact by ID
    app.delete("/artifacts/:id", async (req, res) => {
      const id = req.params.id;
      const result = await historicalArtifactsCollection.deleteOne({
        _id: new ObjectId(id),
      });
      res.send(result);
    });

    // Send a ping to confirm a successful connection
    await client.db("admin").command({ ping: 1 });
    console.log(
      "Pinged your deployment. You successfully connected to MongoDB!"
    );
  } finally {
    // Ensures that the client will close when you finish/error
    // await client.close();
  }
}
run().catch(console.dir);

app.get("/", (req, res) => {
  res.send("Explore historical artifacts");
});

app.listen(port, () => {
  console.log(`Historical Artifacts server is running on port ${port}`);
});
