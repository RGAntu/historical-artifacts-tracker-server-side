require("dotenv").config();
const express = require("express");
const cors = require("cors");
const app = express();
const port = process.env.PORT || 3000;
const admin = require("firebase-admin");
const { MongoClient, ServerApiVersion, ObjectId } = require("mongodb");

const decoded = Buffer.from(
  process.env.FIREBASE_SERVICE_KEY,
  "base64"
).toString("utf8");
const serviceAccount = JSON.parse(decoded);

// Middleware
app.use(cors());
app.use(express.json());

admin.initializeApp({
  credential: admin.credential.cert(serviceAccount),
});

const uri = `mongodb+srv://${process.env.DB_USER}:${process.env.DB_PASS}@cluster0.m3lhrmy.mongodb.net/?retryWrites=true&w=majority&appName=Cluster0`;

// Create a MongoClient with a MongoClientOptions object to set the Stable API version
const client = new MongoClient(uri, {
  serverApi: {
    version: ServerApiVersion.v1,
    strict: true,
    deprecationErrors: true,
  },
});

// verifyFireBaseToken
const verifyFireBaseToken = async (req, res, next) => {
  const authHeader = req.headers?.authorization;

  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res.status(401).send({ message: "unauthorized access" });
  }

  const token = authHeader.split(" ")[1];

  try {
    const decoded = await admin.auth().verifyIdToken(token);
    req.decoded = decoded;
  } catch (error) {
    return res.status(401).send({ message: "unauthorized access" });
  }
  next();
};

// verifyEmailMatch
const verifyEmailMatch = async (req, res, next) => {
  if (req.query.email !== req.decoded.email) {
    return res.status(403).send({ message: "forbidden access" });
  }

  next();
};

async function run() {
  try {
    // Connect the client to the server	(optional starting in v4.7)
    // await client.connect();

    const historicalArtifactsCollection = client
      .db("historicalArtifactsTracker")
      .collection("artifacts");

    // added new
    const commentsCollection = client
      .db("historicalArtifactsTracker")
      .collection("comments");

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

//added new
// POST /artifacts/:id/comments  → Add comment
app.post("/artifacts/:id/comments", async (req, res) => {
  const { id } = req.params;
  const { text, userEmail, userName } = req.body;
  const comment = {
    _id: new ObjectId(), // to help delete later
    text,
    userEmail,
    userName,
    date: new Date(),
  };

  try {
    const result = await historicalArtifactsCollection.updateOne(
      { _id: new ObjectId(id) },
      { $push: { comments: comment } }
    );

    if (result.modifiedCount === 0)
      return res.status(404).json({ error: "Artifact not found" });

    res.status(200).json(comment);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Failed to add comment" });
  }
});

// added new
// DELETE /artifacts/:id/comments/:commentId  → Delete comment
app.delete("/artifacts/:id/comments/:commentId", async (req, res) => {
  const { id, commentId } = req.params;
  const { userEmail } = req.body; // must send from frontend

  try {
    // Find artifact first
    const artifact = await historicalArtifactsCollection.findOne({
      _id: new ObjectId(id),
    });
    if (!artifact) return res.status(404).json({ error: "Artifact not found" });

    const comment = artifact.comments.find(
      (c) => c._id.toString() === commentId
    );
    if (!comment) return res.status(404).json({ error: "Comment not found" });

    // Check permission
    if (comment.userEmail !== userEmail)
      return res.status(403).json({ error: "Not authorized to delete this comment" });

    // Remove comment
    const result = await historicalArtifactsCollection.updateOne(
      { _id: new ObjectId(id) },
      { $pull: { comments: { _id: new ObjectId(commentId) } } }
    );

    if (result.modifiedCount === 0)
      return res.status(400).json({ error: "Failed to delete comment" });

    res.status(200).json({ success: true });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Server error while deleting comment" });
  }
});





    // Get artifacts by user email
    app.get(
      "/my-artifacts",
      verifyFireBaseToken,
      verifyEmailMatch,
      async (req, res) => {
        const email = req.query.email;

        const result = await historicalArtifactsCollection
          .find({ contributorEmail: email })
          .toArray();
        res.send(result);
      }
    );

    //  Get liked artifacts for a user by email
    app.get("/likedArtifacts", async (req, res) => {
      const email = req.query.email?.toLowerCase();

      if (!email) {
        return res.status(400).send({ error: "Email is required" });
      }

      try {
        const likedArtifacts = await historicalArtifactsCollection
          .find({ likedBy: email })
          .toArray();

        res.send(likedArtifacts);
      } catch (error) {
        console.error("Error fetching liked artifacts:", error);
        res.status(500).send({ error: "Failed to fetch liked artifacts" });
      }
    });

    // POST: Add a new artifact
    app.post("/artifacts", async (req, res) => {
      const artifact = req.body;

      // Add initial values
      artifact.likes = 0;
      artifact.likedBy = [];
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

    // PATCH: Toggle Like/Dislike Artifact
    app.patch("/artifacts/:id/like", async (req, res) => {
      const { id } = req.params;
      const email = req.body.email?.toLowerCase();

      if (!email) {
        return res.status(400).send({ error: "Email is required" });
      }

      try {
        if (!ObjectId.isValid(id)) {
          return res.status(400).send({ error: "Invalid artifact ID" });
        }

        const artifact = await historicalArtifactsCollection.findOne({
          _id: new ObjectId(id),
        });

        if (!artifact) {
          return res.status(404).send({ error: "Artifact not found" });
        }

        const alreadyLiked = artifact.likedBy?.includes(email);

        const updateQuery = alreadyLiked
          ? {
              $inc: { likes: -1 },
              $pull: { likedBy: email },
            }
          : {
              $inc: { likes: 1 },
              $addToSet: { likedBy: email },
            };

        const updateResult = await historicalArtifactsCollection.updateOne(
          { _id: new ObjectId(id) },
          updateQuery
        );

        if (updateResult.modifiedCount > 0) {
          res.send({
            success: true,
            liked: !alreadyLiked,
            message: alreadyLiked
              ? "You removed your like from this artifact."
              : "You liked this artifact.",
          });
        } else {
          res.send({
            success: false,
            message: "No changes made.",
          });
        }
      } catch (err) {
        console.error("Error toggling like:", err);
        res.status(500).send({ error: "Internal server error" });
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
